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
