import { LruCache } from "../lib/lruCache";
import { loadImage } from "./imageCache";
import {
    readPersistentPixels,
    writePersistentPixels,
} from "./persistentPixelCache";

const memoryCache = new LruCache<string, ImageData>({
    ttlMs: 5 * 60 * 1000,
    maxEntries: 256,
    maxSize: 64 * 1024 * 1024,
    sizeOf: (pixels) => pixels.data.byteLength,
});

/**
 * The pixels of one frame of a template image. `frameWidth` undefined means
 * the whole image is a single frame. Returns null when the frame lies
 * outside the image.
 *
 * Looks in memory, then IndexedDB, and only then downloads the image.
 */
export async function getTemplatePixels(
    url: string,
    frameIndex: number,
    frameWidth: number | undefined,
): Promise<ImageData | null> {
    const key = `${url}\u0000${frameIndex}\u0000${frameWidth ?? "auto"}`;

    const memoryCached = memoryCache.get(key);
    if (memoryCached) return memoryCached;

    const persistentCached = await readPersistentPixels(key);

    if (persistentCached) {
        memoryCache.set(key, persistentCached);
        return persistentCached;
    }

    const pixels = cropFrame(await loadImage(url), frameIndex, frameWidth);
    if (!pixels) return null;

    memoryCache.set(key, pixels);
    void writePersistentPixels(key, pixels);

    return pixels;
}

function cropFrame(
    image: ImageBitmap,
    frameIndex: number,
    frameWidth = image.width,
): ImageData | null {
    const sourceX = frameIndex * frameWidth;
    const width = Math.min(frameWidth, image.width - sourceX);

    if (width <= 0) return null;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = image.height;

    const context = canvas.getContext("2d");
    if (!context) return null;

    context.drawImage(
        image,
        sourceX,
        0,
        width,
        image.height,
        0,
        0,
        width,
        image.height,
    );

    return context.getImageData(0, 0, width, image.height);
}
