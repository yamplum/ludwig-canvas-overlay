import { fetchImage } from "../lib/request";
import { LruCache } from "../lib/lruCache";

const IMAGE_CACHE_TTL_MS = 5 * 60 * 1000;
const IMAGE_CACHE_MAX_ENTRIES = 128;

const imageCache = new LruCache<string, Promise<ImageBitmap>>({
    ttlMs: IMAGE_CACHE_TTL_MS,
    maxEntries: IMAGE_CACHE_MAX_ENTRIES,
});

/**
 * Downloads and decodes an image, sharing the request between concurrent
 * callers and caching the result for a few minutes.
 */
export function loadImage(url: string): Promise<ImageBitmap> {
    const cached = imageCache.get(url);
    if (cached) return cached;

    const promise = fetchImage(url);

    // Never expire while loading; the TTL starts once the image arrives.
    imageCache.set(url, promise, Infinity);

    promise.then(
        () => {
            if (imageCache.peek(url) === promise) imageCache.set(url, promise);
        },
        () => {
            if (imageCache.peek(url) === promise) imageCache.delete(url);
        },
    );

    return promise;
}
