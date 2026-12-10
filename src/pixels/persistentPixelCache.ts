// Persists decoded template frames in IndexedDB for a few minutes, so that
// reloading the page does not have to download and decode them again.
// Every operation is best-effort: failures just mean a cache miss.

interface PersistentPixelEntry {
    key: string;
    width: number;
    height: number;
    data: ArrayBuffer;
    expiresAt: number;
    byteLength: number;
}

const DB_NAME = "ludwig-template-cache";
const DB_VERSION = 1;
const STORE = "pixels";

const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 256;
const MAX_BYTES = 64 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase | null> | undefined;

function openDb(): Promise<IDBDatabase | null> {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
        if (!("indexedDB" in window)) {
            resolve(null);
            return;
        }

        const request = indexedDB.open(
            DB_NAME,
            DB_VERSION,
        );

        request.onupgradeneeded = () => {
            const db = request.result;

            if (!db.objectStoreNames.contains(STORE)) {
                db.createObjectStore(STORE, { keyPath: "key" });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
    });

    return dbPromise;
}

export async function readPersistentPixels(
    key: string,
): Promise<ImageData | undefined> {
    const db = await openDb();
    if (!db) return undefined;

    return new Promise((resolve) => {
        try {
            const transaction = db.transaction(STORE, "readonly");
            const request = transaction.objectStore(STORE).get(key);

            request.onsuccess = () => {
                const entry = request.result as
                    PersistentPixelEntry | undefined;

                if (!entry) {
                    resolve(undefined);
                    return;
                }

                if (
                    entry.expiresAt <= Date.now() ||
                    !(entry.data instanceof ArrayBuffer) ||
                    !Number.isInteger(entry.width) ||
                    !Number.isInteger(entry.height) ||
                    entry.width <= 0 ||
                    entry.height <= 0
                ) {
                    void deletePersistentPixels(key);
                    resolve(undefined);
                    return;
                }

                try {
                    resolve(
                        new ImageData(
                            new Uint8ClampedArray(entry.data),
                            entry.width,
                            entry.height,
                        ),
                    );
                } catch {
                    void deletePersistentPixels(key);
                    resolve(undefined);
                }
            };

            request.onerror = () => resolve(undefined);
        } catch {
            resolve(undefined);
        }
    });
}

async function deletePersistentPixels(key: string): Promise<void> {
    const db = await openDb();
    if (!db) return;

    try {
        const transaction = db.transaction(STORE, "readwrite");
        transaction.objectStore(STORE).delete(key);
    } catch {
        // Persistent caching is optional.
    }
}

export async function writePersistentPixels(
    key: string,
    pixels: ImageData,
): Promise<void> {
    if (pixels.data.byteLength > MAX_BYTES) return;

    const db = await openDb();
    if (!db) return;

    const entry: PersistentPixelEntry = {
        key,
        width: pixels.width,
        height: pixels.height,
        data: pixels.data.slice().buffer as ArrayBuffer,
        expiresAt: Date.now() + TTL_MS,
        byteLength: pixels.data.byteLength,
    };

    try {
        const transaction = db.transaction(STORE, "readwrite");
        const store = transaction.objectStore(STORE);

        store.put(entry);

        const getAll = store.getAll();

        getAll.onsuccess = () => {
            const entries = (getAll.result as PersistentPixelEntry[]).filter(
                (item) => item.key !== key,
            );

            const now = Date.now();
            let totalBytes = entry.byteLength;

            for (const item of entries) {
                if (item.expiresAt > now) {
                    totalBytes += item.byteLength || item.data.byteLength;
                }
            }

            entries.sort((a, b) => a.expiresAt - b.expiresAt);

            let retainedEntries =
                entries.filter((item) => item.expiresAt > now).length + 1;

            for (const item of entries) {
                if (
                    item.expiresAt <= now ||
                    totalBytes > MAX_BYTES ||
                    retainedEntries > MAX_ENTRIES
                ) {
                    store.delete(item.key);

                    if (item.expiresAt > now) {
                        totalBytes -= item.byteLength || item.data.byteLength;
                        retainedEntries--;
                    }
                }
            }
        };
    } catch {
        // Quota errors and unavailable IndexedDB must not block rendering.
    }
}
