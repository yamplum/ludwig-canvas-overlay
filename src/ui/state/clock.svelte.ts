/** Current time in ms, updated every second while started. */
class Clock {
    now = $state(Date.now());

    /** Starts ticking; returns a function that stops it. */
    start(): () => void {
        const interval = window.setInterval(() => {
            this.now = Date.now();
        }, 1000);

        return () => window.clearInterval(interval);
    }
}

/** Drives the countdowns in the template list. */
export const clock = new Clock();
