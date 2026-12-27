const { app, protocol } = require('electron');
const axios = require('axios');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const { GetMaxCacheSize } = require('./config');

const AppDataPath = app.getPath('userData');
const CachePath = path.join(AppDataPath, 'CVRCache');
const CacheImagesPath = path.join(CachePath, 'Images');
const log = require('./logger').GetLogger('Cache');

// Extensions we may have stored in the image cache. The protocol handler only
// receives a bare hash, so it tries each candidate to locate the file on disk.
const KnownImageExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const MimeByExtension = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
};

// Keep the search card's original hash usable when the detail endpoint
// supplies a different URL. The file is stored once, under its real URL hash.
const searchAliases = new Map();

async function GetCachedFilePath(hash) {
    hash = searchAliases.get(hash) || hash;
    if (!hash) return null;
    for (const ext of KnownImageExtensions) {
        const candidate = path.join(CacheImagesPath, hash + ext);
        try {
            await fs.promises.access(candidate, fs.constants.R_OK);
            return candidate;
        } catch { /* try next extension */ }
    }
    return null;
}

exports.GetCachedFilePath = GetCachedFilePath;


exports.GetHash = (string) => {
    return new Promise((resolve) => {
        resolve(crypto.createHash('sha1').update(string).digest('hex'));
    });
};

let queue = [];
let window;
let processing = true;

exports.Initialize = (win) => {
    window = win;
};

let protocolRegistered = false;
exports.RegisterProtocol = () => {
    if (protocolRegistered) return;
    protocolRegistered = true;

    protocol.handle('cvr-image', async (request) => {
        try {
            // URL form is cvr-image://<hash> — the hash lands in hostname.
            const url = new URL(request.url);
            const hash = url.hostname;
            const filePath = await GetCachedFilePath(hash);
            if (!filePath) return new Response(null, { status: 404 });

            const data = await fs.promises.readFile(filePath);
            const mime = MimeByExtension[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
            return new Response(data, {
                status: 200,
                headers: {
                    'Content-Type': mime,
                    'Cache-Control': 'public, max-age=86400',
                },
            });
        }
        catch (err) {
            log.error('[cvr-image protocol] Failed to serve request', request.url, err);
            return new Response(null, { status: 500 });
        }
    });
};

exports.ResetProcessQueue = () => {
    searchAliases.clear();
    queue = [];
    processing = false;
};
exports.StartProcessQueue = () => {
    processing = true;
    for (let i = 0; i < MaxConcurrentFetches; i++) {
        ProcessQueue().then().catch((err) => log.error('[Initialized] ProcessQueue...', err));
    }
};

exports.QueueFetchImage = (urlObj) => {
    if (urlObj) {
        queue.push(urlObj);
        if (processing) {
            ProcessQueue().then().catch((err) => log.error('[QueueFetchImage] ProcessQueue...', err));
        }
    }
};

let timeoutId;
function QueueCacheClean() {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(CleanCache, 2000);
}

function NotifyImageReady(urlObj) {
    // The renderer doesn't need the bytes — it'll request them via the
    // cvr-image:// protocol handler, which streams straight from disk.
    window.webContents.send('image-load', {
        imageUrl: urlObj.url,
        imageHash: urlObj.hash,
    });
}

const MaxConcurrentFetches = 6;
const fetchingHashes = new Map();
let activeFetches = 0;
async function ProcessQueue() {

    if (activeFetches >= MaxConcurrentFetches || queue.length === 0) {
        return;
    }

    activeFetches++;
    try {
        // Process Queue if there is stuff in the queue
        while (queue.length > 0) {
            const urlObj = queue.shift();
            try {
                await FetchImage(urlObj);
            }
            catch (error) {
                log.error(`[FetchImage] Failed to load ${urlObj.hash}: ${error.message}`);
            }
        }
    }
    finally {
        activeFetches--;
    }

    if (activeFetches === 0) QueueCacheClean();
}


async function FetchImage({ url, hash, resolveMissing }) {
    if (searchAliases.has(hash)) {
        if (await GetCachedFilePath(hash)) {
            NotifyImageReady({ url, hash });
            return;
        }
        searchAliases.delete(hash);
    }

    if (url) {
        try {
            await EnsureImage(url, hash);
            NotifyImageReady({ url, hash });
            return;
        }
        catch (error) {
            if (!resolveMissing || error.response?.status !== 404) throw error;
        }
    }

    const replacement = await resolveMissing?.();
    if (!replacement || replacement === url) return;
    const replacementHash = await exports.GetHash(replacement);
    await EnsureImage(replacement, replacementHash);
    searchAliases.set(hash, replacementHash);
    NotifyImageReady({ url: replacement, hash });
}

// A detail page may request the same file while a search fallback is loading.
// Both callers need to know when that single write has completed.
async function EnsureImage(url, hash) {
    if (fetchingHashes.has(hash)) return fetchingHashes.get(hash);
    const pending = CacheImage(url, hash);
    fetchingHashes.set(hash, pending);
    try {
        await pending;
    } finally {
        fetchingHashes.delete(hash);
    }
}

async function CacheImage(url, hash) {
    let extension = path.extname(new URL(url).pathname).toLowerCase();
    if (KnownImageExtensions.includes(extension)) {
        try {
            await fs.promises.access(path.join(CacheImagesPath, hash + extension), fs.constants.R_OK);
            return;
        } catch { /* not cached */ }
    } else if (await GetCachedFilePath(hash)) return;

    const response = await axios.get(url, { responseType: 'arraybuffer' });
    if (response.status !== 200 || !response.data?.length) throw new Error('Empty or unsuccessful image response');
    const imageType = response.headers['content-type']?.split(';')[0].toLowerCase();
    if (!KnownImageExtensions.includes(extension)) {
        extension = KnownImageExtensions.find(ext => MimeByExtension[ext] === imageType);
        if (!extension) throw new Error(`Unsupported image format: ${imageType}`);
    }
    if (imageType?.startsWith('text/')) throw new Error(`Unexpected image response: ${imageType}`);
    await fs.promises.mkdir(CacheImagesPath, { recursive: true });
    await fs.promises.writeFile(path.join(CacheImagesPath, hash + extension), response.data);
}

function BytesToMegabytes(bytesSize) {
    return bytesSize / Math.pow(1024, 2);
}

function MegabytesToBytes(megabytesSize) {
    return megabytesSize * Math.pow(1024, 2);
}

async function CleanCache() {

    log.verbose('[CleanCache] Cleaning the cache...');

    try {
        const MaxSizeInBytes = MegabytesToBytes(GetMaxCacheSize());

        const fileNames = await fs.promises.readdir(CacheImagesPath);

        let folderSize = 0;
        const files = [];
        for (const fileName of fileNames) {
            const filePath = path.join(CacheImagesPath, fileName);
            const fileStats = await fs.promises.stat(filePath);
            folderSize += fileStats.size;
            files.push({ path: filePath, size: fileStats.size, accessDate: fileStats.atime });
        }

        // We're over the cache limit, let's delete until we have less than 90% than our cache used!
        if (BytesToMegabytes(folderSize) > GetMaxCacheSize()) {
            const targetBytes = MaxSizeInBytes * 0.9;
            files.sort((a, b) => a.accessDate.getTime() - b.accessDate.getTime());
            for (const file of files) {
                await fs.promises.unlink(file.path);
                folderSize -= file.size;
                if (folderSize <= targetBytes) break;
            }
        }
    }
    catch (e) {
        log.error('[CleanCache] Cleaning cache...', e);
    }
}

async function ClearAllCachedImages() {
    searchAliases.clear();
    log.info('[ClearAllCachedImages] Clearing all cached images...');
    
    try {
        // Check if the cache directory exists
        try {
            await fs.promises.access(CacheImagesPath, fs.constants.F_OK);
        } catch (err) {
            // Directory doesn't exist, nothing to clear
            log.info('[ClearAllCachedImages] Cache directory does not exist, nothing to clear');
            return { success: true, message: 'No cached images to clear' };
        }

        // Get all files in the cache directory
        const fileNames = await fs.promises.readdir(CacheImagesPath);
        
        if (fileNames.length === 0) {
            log.info('[ClearAllCachedImages] Cache directory is already empty');
            return { success: true, message: 'Cache directory is already empty' };
        }

        let deletedCount = 0;
        let totalSize = 0;

        // Delete all files
        for (const fileName of fileNames) {
            const filePath = path.join(CacheImagesPath, fileName);
            try {
                const fileStats = await fs.promises.stat(filePath);
                totalSize += fileStats.size;
                await fs.promises.unlink(filePath);
                deletedCount++;
            } catch (err) {
                log.error(`[ClearAllCachedImages] Failed to delete file ${filePath}:`, err);
            }
        }

        const totalSizeMB = BytesToMegabytes(totalSize);
        log.info(`[ClearAllCachedImages] Successfully deleted ${deletedCount} files, freed ${totalSizeMB.toFixed(2)} MB`);
        
        return { 
            success: true, 
            message: `Successfully cleared ${deletedCount} cached images (${totalSizeMB.toFixed(2)} MB freed)` 
        };
    }
    catch (e) {
        log.error('[ClearAllCachedImages] Error clearing cached images:', e);
        return { 
            success: false, 
            message: `Failed to clear cached images: ${e.message}` 
        };
    }
}

exports.ClearAllCachedImages = ClearAllCachedImages;

// Get cached image file path for XSOverlay notifications
exports.GetCachedImagePath = async (imageUrl) => {
    if (!imageUrl) return null;
    
    try {
        const hash = await exports.GetHash(imageUrl);
        return await GetCachedFilePath(hash);
    } catch (err) {
        return null; // Image not cached or not accessible
    }
};
