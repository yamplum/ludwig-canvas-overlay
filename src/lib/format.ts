/** Formats a duration as `HH:MM:SS`, prefixed with `Nd ` past one day. */
export function formatDuration(totalSeconds: number): string {
    const seconds = Math.max(0, Math.ceil(totalSeconds));
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    const time = [hours, minutes, remainingSeconds]
        .map((part) => String(part).padStart(2, "0"))
        .join(":");

    return days > 0 ? `${days}d ${time}` : time;
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/** "just now", "5 min ago", "3 h ago", or the date for anything older. */
export function formatTimeAgo(timestamp: number, now: number): string {
    const minutes = Math.floor((now - timestamp) / 60_000);

    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;

    return new Date(timestamp).toLocaleDateString();
}

/** "1 template", "2 templates". */
export function plural(count: number, noun: string): string {
    return `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * `part` as a percentage of `whole`, rounded down so that it only shows
 * 100% when complete.
 */
export function formatPercent(part: number, whole: number, decimals = 1): string {
    if (whole <= 0) return "0%";

    const factor = 10 ** decimals;
    const percent = Math.floor((part / whole) * 100 * factor) / factor;

    return `${percent.toFixed(decimals)}%`;
}
