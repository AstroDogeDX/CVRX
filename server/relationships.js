const { isDeepStrictEqual } = require('node:util');

const minute = 60000;

// Per-login state. The friends endpoint supplies membership and categories,
// while the socket owns presence. Profile reads can confirm both relationships.
class Relationships {
    constructor(http, loadImages, publish) {
        this.http = http;
        this.loadImages = loadImages;
        this.publish = publish;
        this.friends = Object.create(null);
        this.blocked = new Set();
        this.outgoing = new Set();
        this.pending = new Set();
        this.awaitingList = new Set();
        this.revisions = new Map();
        this.profileReads = new Map();
        this.revision = 0;
        this.lastChecked = new Map();
        this.recent = new Set();
        this.requestRevision = 0;
        this.nextCheck = 0;
        this.failures = 0;
    }

    stop() {
        this.stopped = true;
        clearInterval(this.interval);
        clearTimeout(this.debounce);
        this.cancelRefresh?.(false);
        this.publish = () => {};
    }

    flags(id) {
        return { isFriend: !!this.friends[id], isBlocked: this.blocked.has(id), requestSent: this.outgoing.has(id) };
    }

    update(id, changes, user) {
        const before = this.flags(id);
        if (changes.isFriend === false) delete this.friends[id];
        if (changes.isFriend === true) {
            this.outgoing.delete(id);
            if (!this.friends[id]) {
                const { name, imageUrl, imageHash, categories, onlineState, isOnline, isConnected, instance } = user;
                this.friends[id] = { id, name: name || 'Unknown', imageUrl, imageHash, categories, isOnline: isOnline ?? onlineState, isConnected, instance };
            }
        }
        if (changes.isBlocked === true) this.blocked.add(id);
        if (changes.isBlocked === false) this.blocked.delete(id);
        if (changes.requestSent && !this.friends[id]) this.outgoing.add(id);
        if (changes.requestSent === false) this.outgoing.delete(id);
        const after = this.flags(id);
        if (!isDeepStrictEqual(before, after)) {
            this.revisions.set(id, ++this.revision);
            this.publish([id], before.isFriend !== after.isFriend);
        }
    }

    refresh() {
        if (this.stopped) return Promise.resolve();
        if (!this.refreshing) {
            this.refreshing = this.fetchFriends().finally(() => { this.refreshing = null; });
        }
        return this.refreshing;
    }

    async fetchFriends() {
        const started = this.revision;
        const list = await this.http.GetMyFriends();
        const next = Object.create(null);
        for (const entry of list) {
            if (this.stopped) return;
            if (entry.id === this.self) continue;
            const cached = this.friends[entry.id];
            if (cached?.imageHash && entry.imageUrl === cached.imageUrl) entry.imageHash = cached.imageHash;
            else await this.loadImages(entry);
            next[entry.id] = entry;
        }
        if (this.stopped) return;

        const changed = [];
        for (const id of new Set([...Object.keys(this.friends), ...Object.keys(next)])) {
            const previous = this.friends[id];
            if ((this.pending.has(id) && !this.awaitingList.has(id)) || this.revisions.get(id) > started) {
                if (previous) next[id] = previous;
                else delete next[id];
                continue;
            }
            if (next[id]) {
                next[id] = { ...previous, ...next[id] };
                this.outgoing.delete(id);
            }
            if (!!previous !== !!next[id]) {
                changed.push(id);
                this.revisions.set(id, ++this.revision);
            }
        }
        if (this.loaded && isDeepStrictEqual(this.friends, next)) return;
        this.loaded = true;
        this.friends = next;
        this.publish(changed, true);
    }

    async profile(id, background = false) {
        id = id.toLowerCase();
        const read = Symbol();
        this.profileReads.set(id, read);
        const started = this.revisions.get(id);
        const duringAction = this.pending.has(id);
        let user;
        let latest;
        try {
            user = await this.http.GetUserById(id);
            if (user?.id?.toLowerCase() !== id) throw new Error('Unexpected user profile');
            if (!background || (user.isFriend && !this.friends[id])) await this.loadImages(user);
        } finally {
            latest = this.profileReads.get(id) === read;
            if (latest) this.profileReads.delete(id);
        }
        if (this.stopped) throw new Error('Session ended');
        if (id === this.self) return user;
        if (!background) this.touch(id);
        this.lastChecked.set(id, Date.now());
        if (latest && !duringAction && !this.pending.has(id) && this.revisions.get(id) === started) {
            this.update(id, { isFriend: user.isFriend, isBlocked: user.isBlocked }, user);
        }
        return { ...user, ...this.flags(id) };
    }

    touch(id) {
        this.recent.delete(id);
        this.recent.add(id);
        // Leave room for rotating visible players within each ten-minute cycle.
        if (this.recent.size > 6) this.recent.delete(this.recent.values().next().value);
    }

    // Membership changes are optimistic until a fresh read confirms them.
    async act(id, changes, send, user, reconcile) {
        if (!id || id === this.self || this.stopped || this.pending.has(id) || (changes.isFriend && !user)) {
            throw new Error('Invalid or pending relationship action');
        }
        const before = this.flags(id);
        const oldFriend = this.friends[id];
        this.pending.add(id);
        this.touch(id);
        try {
            this.update(id, changes, user);
            await send(id);
            if (this.stopped) return;
            // A socket write isn't an acknowledgement. Use the same debounced
            // list read as type 11, including for a reciprocal friend request.
            if (changes.isBlocked === undefined) {
                this.awaitingList.add(id);
                const refreshed = await reconcile();
                if (this.stopped) return;
                if (changes.requestSent) return;
                if (!refreshed || !!this.friends[id] !== changes.isFriend) {
                    throw new Error('Friendship change was not confirmed');
                }
            } else {
                await new Promise(resolve => setTimeout(resolve, 800));
                if (this.stopped) return;
                const confirmed = await this.http.GetUserById(id);
                if (this.stopped) return;
                if (confirmed?.id !== id || confirmed.isBlocked !== changes.isBlocked) {
                    throw new Error('Block change was not confirmed');
                }
                if (confirmed.isFriend && !this.friends[id]) await this.loadImages(confirmed);
                if (this.stopped) return;
                this.update(id, { isFriend: confirmed.isFriend, isBlocked: confirmed.isBlocked }, confirmed);
                this.lastChecked.set(id, Date.now());
            }
        } catch (error) {
            if (!this.stopped) {
                this.update(id, before, oldFriend);
            }
            throw error;
        } finally {
            this.pending.delete(id);
            this.awaitingList.delete(id);
        }
    }

    // Never annotate the HTTP snapshot in place. Presence can move friends
    // between instances without another full world/instance fetch.
    instance(raw) {
        const members = (raw.members || []).map(member => ({
            ...member, ...this.flags(member.id), isUs: member.id === this.self,
        }));
        return { ...raw, members };
    }

    activeInstances(snapshots, me) {
        const locations = new Map();
        const known = new Set();
        for (const person of [me, ...Object.values(this.friends)]) {
            if (!person?.id || person.instance === undefined) continue;
            known.add(person.id);
            const room = person.instance?.id;
            if (!room) continue;
            if (!locations.has(room)) locations.set(room, []);
            const { id, name, imageHash } = person;
            locations.get(room).push({ id, name, imageHash });
        }
        const result = [];
        for (const raw of snapshots) {
            const members = [...(locations.get(raw.id) || []), ...(raw.members || []).filter(member => !known.has(member.id))];
            if (!members.length) continue;
            const instance = this.instance({ ...raw, members, currentPlayerCount: members.length });
            instance.members.sort((a, b) => Number(b.isUs || b.isFriend) - Number(a.isUs || a.isFriend));
            result.push(instance);
        }
        return result;
    }

    async verify(profileId, visibleIds, enabled) {
        const now = Date.now();
        if (this.busy || this.stopped || now < this.nextCheck || !enabled()) return;
        this.busy = true;
        this.nextCheck = now + minute;
        try {
            const visibleSet = new Set(visibleIds.filter(id => typeof id === 'string'));
            for (const [id, checked] of this.lastChecked) {
                if (now - checked >= 10 * minute && !visibleSet.has(id)) this.lastChecked.delete(id);
            }
            const visible = Array.from(visibleSet);
            const oldest = id => this.lastChecked.get(id) || 0;
            visible.sort((a, b) => oldest(a) - oldest(b));
            const recent = Array.from(this.recent).reverse();
            const blocked = visible.filter(id => this.blocked.has(id));
            const queue = new Set([profileId, ...recent, ...blocked, ...visible]);
            let count = 0;
            for (const id of queue) {
                if (this.stopped || !enabled() || count >= 2) break;
                if (typeof id !== 'string' || !id || id === this.self || this.pending.has(id) || now - oldest(id) < 10 * minute) continue;
                this.lastChecked.set(id, now);
                count++;
                await this.profile(id, true);
                this.failures = 0;
            }
        } catch (error) {
            this.nextCheck = Math.max(error.retryAt || 0, Date.now() + minute * 2 ** Math.min(++this.failures, 6));
            throw error;
        } finally {
            this.busy = false;
        }
    }
}

module.exports = Relationships;
