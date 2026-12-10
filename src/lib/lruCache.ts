interface Entry<V> {
    value: V;
    expiresAt: number;
    size: number;
}

export interface LruCacheOptions<V> {
    ttlMs: number;
    maxEntries: number;
    /** Optional total size limit, measured with `sizeOf`. */
    maxSize?: number;
    sizeOf?: (value: V) => number;
}

/**
 * In-memory cache that drops entries after a TTL and evicts the least
 * recently used ones past `maxEntries` / `maxSize`. A Map keeps insertion
 * order, so re-inserting on access is enough to track recency.
 */
export class LruCache<K, V> {
    #entries = new Map<K, Entry<V>>();
    #totalSize = 0;

    constructor(private readonly options: LruCacheOptions<V>) {}

    get(key: K): V | undefined {
        this.#dropExpired();

        const entry = this.#entries.get(key);
        if (!entry) return undefined;

        this.#entries.delete(key);
        this.#entries.set(key, entry);

        return entry.value;
    }

    /** Stores `value`; `ttlMs` overrides the default (Infinity = never). */
    set(key: K, value: V, ttlMs = this.options.ttlMs): void {
        this.delete(key);

        const size = this.options.sizeOf?.(value) ?? 0;
        this.#entries.set(key, { value, expiresAt: Date.now() + ttlMs, size });
        this.#totalSize += size;

        this.#evict();
    }

    /** The value without touching recency or expiry. */
    peek(key: K): V | undefined {
        return this.#entries.get(key)?.value;
    }

    delete(key: K): void {
        const entry = this.#entries.get(key);
        if (!entry) return;

        this.#entries.delete(key);
        this.#totalSize -= entry.size;
    }

    #dropExpired(): void {
        const now = Date.now();

        for (const [key, entry] of this.#entries) {
            if (entry.expiresAt <= now) this.delete(key);
        }
    }

    #evict(): void {
        const { maxEntries, maxSize = Infinity } = this.options;

        while (
            this.#entries.size > maxEntries ||
            this.#totalSize > maxSize
        ) {
            const oldest = this.#entries.keys().next();
            if (oldest.done) break;
            this.delete(oldest.value);
        }
    }
}
