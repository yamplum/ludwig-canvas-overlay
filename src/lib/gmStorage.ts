import { GM } from "$";

// Greasemonkey 4 style storage (GM.getValue / GM.setValue) is async only,
// but the UI wants to read settings synchronously. So every key is
// registered up front, all of them are loaded once before the UI mounts
// (preloadStorage), and after that reads come from this cache while writes
// go to both the cache and, in the background, the userscript manager.

const registeredKeys = new Set<string>();
const cache = new Map<string, unknown>();
let preloaded = false;

/** Declares a key to load in preloadStorage(). Call at module load time. */
export function registerStorageKey(key: string): void {
    registeredKeys.add(key);
}

/** Loads every registered key. Must finish before readStored() is used. */
export async function preloadStorage(): Promise<void> {
    const keys = [...registeredKeys];
    const values = await Promise.all(
        keys.map((key) => GM.getValue<unknown>(key, undefined)),
    );

    keys.forEach((key, index) => {
        if (values[index] !== undefined) cache.set(key, values[index]);
    });

    preloaded = true;
}

export function readStored<T>(key: string, fallback: T): T {
    if (!preloaded || !registeredKeys.has(key)) {
        throw new Error(`Storage key read before it was preloaded: ${key}`);
    }

    return cache.has(key) ? (cache.get(key) as T) : fallback;
}

export function writeStored(key: string, value: unknown): void {
    cache.set(key, value);

    GM.setValue(key, value).catch((error: unknown) =>
        console.error(`[Ludwig] Could not save ${key}:`, error),
    );
}
