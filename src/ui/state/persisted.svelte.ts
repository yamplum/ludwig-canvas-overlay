import {
    readStored,
    registerStorageKey,
    writeStored,
} from "../../lib/gmStorage";

/**
 * Reactive value backed by userscript storage. Reading `.value` is tracked by
 * Svelte like any other $state; assigning it also saves it.
 *
 * Instances can be created at module load time, but `.value` may only be
 * read once storage has been preloaded (see lib/gmStorage.ts).
 *
 * `isValid` guards against stale or hand-edited stored values: anything it
 * rejects is replaced by `fallback`.
 */
export class Persisted<T> {
    /** Set once the value is assigned; until then it comes from storage. */
    #assigned = $state<{ value: T }>();

    constructor(
        private readonly key: string,
        private readonly fallback: T,
        private readonly isValid: (value: unknown) => value is T = (
            value,
        ): value is T => typeof value === typeof fallback,
    ) {
        registerStorageKey(key);
    }

    get value(): T {
        if (this.#assigned) return this.#assigned.value;

        const stored = readStored<unknown>(this.key, this.fallback);
        return this.isValid(stored) ? stored : this.fallback;
    }

    set value(next: T) {
        this.#assigned = { value: next };
        writeStored(this.key, $state.snapshot(next));
    }
}

/** Type guard for a string union, e.g. `oneOf("off", "half", "full")`. */
export function oneOf<const T extends string>(...options: T[]) {
    return (value: unknown): value is T =>
        typeof value === "string" && (options as string[]).includes(value);
}
