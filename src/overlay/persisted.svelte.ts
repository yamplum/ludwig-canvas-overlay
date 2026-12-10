import { GM_getValue, GM_setValue } from "$";

/**
 * Reactive value backed by userscript storage. Reading `.value` is tracked by
 * Svelte like any other $state; assigning it also saves it.
 *
 * `isValid` guards against stale or hand-edited stored values: anything it
 * rejects is replaced by `fallback`.
 */
export class Persisted<T> {
    #value: T;

    constructor(
        private readonly key: string,
        fallback: T,
        isValid: (value: unknown) => value is T = (value): value is T =>
            typeof value === typeof fallback,
    ) {
        const stored = GM_getValue<unknown>(key, fallback);
        this.#value = $state(isValid(stored) ? stored : fallback);
    }

    get value(): T {
        return this.#value;
    }

    set value(next: T) {
        this.#value = next;
        GM_setValue(this.key, $state.snapshot(next));
    }
}

/** Type guard for a string union, e.g. `oneOf("off", "half", "full")`. */
export function oneOf<const T extends string>(...options: T[]) {
    return (value: unknown): value is T =>
        typeof value === "string" && (options as string[]).includes(value);
}
