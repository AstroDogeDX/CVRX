const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

// Run the real search, queue and protocol handler without Electron or a login.
test('search recovers missing thumbnails through details and reuses the canonical file', { timeout: 5000 }, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cvrx-search-'));
    const events = new EventEmitter();
    const downloads = [];
    const lookups = [];
    let serve;
    const stale = 'https://images.test/stale.png';
    const current = 'https://images.test/current';
    const good = 'https://images.test/good.png';
    const api = {
        Search: async () => [
            { type: 'avatar', id: 'a', imageUrl: stale },
            { type: 'world', id: 'w', imageUrl: good },
            { type: 'prop', id: 'p' },
        ],
        GetAvatarById: async id => { lookups.push(id); return { imageUrl: current }; },
        GetWorldById: async () => assert.fail('Working thumbnails should not request details'),
        GetPropById: async id => { lookups.push(id); return { imageUrl: good }; },
    };
    const mock = (name, exports) => {
        const key = require.resolve(name);
        const original = require.cache[key];
        require.cache[key] = { exports, loaded: true };
        t.after(() => {
            if (original) require.cache[key] = original;
            else delete require.cache[key];
        });
    };
    mock('electron', {
        app: { getPath: () => root },
        protocol: { handle: (_scheme, handler) => { serve = handler; } },
    });
    mock('axios', {
        get: async url => {
            downloads.push(url);
            if (url === stale) throw Object.assign(new Error('Not found'), { response: { status: 404 } });
            return { status: 200, data: Buffer.from(url), headers: { 'content-type': url === current ? 'image/webp' : 'image/png' } };
        },
    });
    mock('../server/api_cvr_http', api);
    mock('../server/logger', { GetLogger: () => ({ error: assert.fail, verbose() {}, info() {} }) });
    mock('../server/config', { GetMaxCacheSize: () => 100 });
    for (const name of ['api_cvr_ws', 'updater', 'utils', 'notification-helper', 'notification-manager']) {
        mock('../server/' + name, {});
    }
    const cache = require('../server/cache');
    const { Core } = require('../server/data');
    const core = Object.create(Core.prototype);
    core.relationships = { stopped: false };
    cache.Initialize({ webContents: { send: (name, data) => events.emit(name, data.imageHash) } });
    cache.RegisterProtocol();
    t.after(async () => {
        await cache.ClearAllCachedImages();
        fs.rmdirSync(path.join(root, 'CVRCache', 'Images'));
        fs.rmdirSync(path.join(root, 'CVRCache'));
        fs.rmdirSync(root);
    });

    async function search() {
        const ready = new Set();
        const record = hash => ready.add(hash);
        events.on('image-load', record);
        const results = await core.Search('test');
        const hashes = results.map(result => result.imageHash);
        await t.waitFor(() => assert.ok(hashes.every(hash => ready.has(hash))), { timeout: 1500 });
        events.off('image-load', record);
        return hashes;
    }
    // The detail page has already cached this image under its current URL.
    const detailHash = await cache.GetHash(current);
    cache.QueueFetchImage({ url: current, hash: detailHash });
    await t.waitFor(async () => assert.ok(await cache.GetCachedFilePath(detailHash)));
    const [avatar, world, prop] = await search();
    assert.deepEqual(lookups.sort(), ['a', 'p']);
    assert.deepEqual(downloads.sort(), [current, good, stale]);
    const read = async hash => (await serve({ url: 'cvr-image://' + hash })).text();
    assert.equal(await read(avatar), current);
    assert.equal(await read(world), good);
    assert.equal(await read(prop), good);
    assert.equal(await cache.GetCachedFilePath(avatar), await cache.GetCachedFilePath(detailHash));

    // No additional HTTP calls on a repeat search in the same session.
    await search();
    assert.equal(downloads.length, 3);
    assert.equal(lookups.length, 2);

    // A cleared cache should fetch the fallback again, sharing one in-flight
    // download with a concurrent detail request for the same URL.
    await cache.ClearAllCachedImages();
    const previous = downloads.length;
    api.GetAvatarById = async () => {
        cache.QueueFetchImage({ url: current, hash: detailHash });
        return { imageUrl: current };
    };
    await search();
    assert.deepEqual(downloads.slice(previous).sort(), [current, good, stale]);
    assert.equal(await read(avatar), current);
});
