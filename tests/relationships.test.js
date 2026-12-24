const test = require('node:test');
const assert = require('node:assert/strict');
const Relationships = require('../server/relationships');

const player = { id: 'a', name: 'Alice' };
const noop = async () => {};
function setup(http = {}) {
    const updates = [];
    const session = new Relationships(http, noop, (ids, listChanged) => updates.push({ ids, listChanged }));
    session.self = 'me';
    return { session, updates };
}

test('coalesces list reads, preserves socket presence and skips unchanged snapshots', async () => {
    let calls = 0;
    const { session, updates } = setup({ GetMyFriends: async () => {
        calls++;
        return [{ ...player, categories: ['abc'] }];
    } });
    await Promise.all([session.refresh(), session.refresh()]);
    assert.equal(calls, 1);
    Object.assign(session.friends.a, { isOnline: true, instance: { id: 'room' } });
    await session.refresh();
    assert.equal(session.friends.a.instance.id, 'room');
    assert.equal(updates.length, 1);
});

test('instance overlays clear obsolete flags, retain former friends and leave raw membership untouched', () => {
    const { session } = setup();
    const raw = { id: 'room', members: [{ ...player, isFriend: true, isBlocked: true }, { id: 'me' }] };
    session.update('a', { isFriend: true, isBlocked: true }, player);
    assert.equal(session.instance(raw).members[0].isBlocked, true);
    session.friends.a.instance = { id: 'elsewhere' };
    assert.deepEqual(session.activeInstances([raw])[0].members.map(m => m.id), ['me']);
    session.update('a', { isFriend: false, isBlocked: false });
    const [result] = session.activeInstances([raw]);
    assert.equal(result.members.length, 2);
    assert.equal(result.members[0].isFriend, false);
    assert.equal(result.members[1].isBlocked, false);
    assert.equal(result.members[1].isFriend, false);
    assert.equal(raw.members[0].isBlocked, true);
});

test('an old profile cannot undo a newer list update, or vice versa', async () => {
    const stale = Promise.withResolvers();
    const http = { GetMyFriends: async () => [player], GetUserById: () => stale.promise };
    const { session } = setup(http);
    const profile = session.profile('a');
    await session.refresh();
    stale.resolve({ ...player, isFriend: false, isBlocked: false });
    assert.equal((await profile).isFriend, true);
    const list = Promise.withResolvers();
    http.GetMyFriends = () => list.promise;
    const refresh = session.refresh();
    await session.profile('a');
    list.resolve([player]);
    await refresh;
    assert.equal(session.flags('a').isFriend, false);
});

test('friend actions are optimistic, recover from failures and handle reciprocal requests', async () => {
    const { session } = setup({ GetMyFriends: async () => [player] });
    const reconcile = async () => { await session.refresh(); return true; };
    const pending = session.act('a', { isFriend: true }, noop, player, reconcile);
    assert.equal(session.flags('a').isFriend, true);
    await pending;
    await assert.rejects(session.act('a', { isFriend: false }, noop, null, reconcile));
    assert.equal(session.flags('a').isFriend, true);
    session.update('a', { isFriend: false });
    await session.act('a', { requestSent: true }, noop, null, reconcile);
    assert.deepEqual(session.flags('a'), { isFriend: true, isBlocked: false, requestSent: false });
    await assert.rejects(session.act('a', { isBlocked: true }, async () => { throw Error('offline'); }));
    assert.equal(session.flags('a').isBlocked, false);
});

test('an ordinary outgoing request stays pending until friendship is confirmed', async () => {
    let friends = [];
    const { session } = setup({ GetMyFriends: async () => friends });
    await session.act('a', { requestSent: true }, noop, null, () => session.refresh());
    assert.equal(session.flags('a').requestSent, true);
    assert.equal(session.flags('a').isFriend, false);
    friends = [player];
    await session.refresh();
    assert.equal(session.flags('a').requestSent, false);
    assert.equal(session.flags('a').isFriend, true);
});

test('a later profile wins even when the older one returns last', async () => {
    const slow = Promise.withResolvers();
    const http = { GetUserById: () => slow.promise };
    const { session } = setup(http);
    const first = session.profile('a');
    http.GetUserById = async () => ({ ...player, isBlocked: false });
    await session.profile('a');
    slow.resolve({ ...player, isBlocked: true });
    assert.equal((await first).isBlocked, false);
});

test('logout discards outstanding list and profile results', async () => {
    const { session, updates } = setup({
        GetMyFriends: async () => [player],
        GetUserById: async () => ({ ...player, isBlocked: true }),
    });
    const refresh = session.refresh();
    const profile = session.profile('a');
    session.stop();
    await refresh;
    await assert.rejects(profile, /Session ended/);
    assert.equal(updates.length, 0);
    assert.equal(session.blocked.size, 0);
});

test('block confirmation, rollback and profile reconciliation', async () => {
    const http = { GetUserById: async () => ({ ...player, isFriend: false, isBlocked: true }) };
    const { session } = setup(http);
    await session.act('a', { isBlocked: true }, noop);
    await assert.rejects(session.act('a', { isBlocked: false }, noop));
    assert.equal(session.blocked.has('a'), true);
    http.GetUserById = async () => ({ ...player, isFriend: false, isBlocked: false });
    await session.profile('a');
    assert.equal(session.blocked.has('a'), false);
});

test('optional verification obeys priority, concurrency, rate limits, cooldown and session end', async () => {
    const calls = [];
    const { session } = setup({ GetUserById: async id => {
        calls.push(id);
        if (id === 'limit') throw Object.assign(Error('throttled'), { retryAt: Date.now() + 600000 });
        return { id, isBlocked: true };
    } });
    const visible = ['me', 'a', 'blocked'];
    session.blocked.add('blocked');
    await session.verify('profile', visible, () => false);
    assert.equal(calls.length, 0);
    const verify = () => session.verify('profile', visible, () => true);
    await Promise.all([verify(), verify()]);
    await verify();
    assert.deepEqual(calls, ['profile', 'blocked']);
    session.nextCheck = 0;
    await verify();
    assert.deepEqual(calls, ['profile', 'blocked', 'a']);
    session.nextCheck = 0;
    await assert.rejects(session.verify('limit', visible, () => true));
    assert.ok(session.nextCheck >= Date.now() + 590000);
    session.stop();
    session.nextCheck = 0;
    await session.verify('other', visible, () => true);
    assert.equal(calls.length, 4);
});
