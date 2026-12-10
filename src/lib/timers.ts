// setTimeout stores its delay as a signed 32-bit integer: anything above
// ~24.8 days overflows and fires immediately. Waking up early is harmless
// as long as callers recompute what to wait for when the timer fires.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Schedules `callback` `slackMs` after the Unix timestamp `atSeconds` (or
 * earlier, if that is too far away for setTimeout). Returns the timer id.
 */
export function setTimeoutAt(
    callback: () => void,
    atSeconds: number,
    slackMs = 0,
): number {
    const delay = Math.max(0, atSeconds * 1000 - Date.now()) + slackMs;
    return window.setTimeout(callback, Math.min(delay, MAX_TIMEOUT_MS));
}

/** A single pending timeout that can be replaced or cancelled. */
export class Timer {
    #id: number | undefined;

    /** Replaces any pending callback with one at `atSeconds`. */
    at(atSeconds: number, callback: () => void, slackMs = 0): void {
        this.clear();
        this.#id = setTimeoutAt(
            () => {
                this.#id = undefined;
                callback();
            },
            atSeconds,
            slackMs,
        );
    }

    clear(): void {
        if (this.#id !== undefined) {
            window.clearTimeout(this.#id);
            this.#id = undefined;
        }
    }
}
