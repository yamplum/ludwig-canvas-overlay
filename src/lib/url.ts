/**
 * Resolves `value` (optionally against `baseUrl`) and returns it only if it
 * is an http(s) URL.
 */
export function normalizeHttpUrl(
    value: string,
    baseUrl?: string,
): string | undefined {
    try {
        const url = new URL(value.trim(), baseUrl);
        if (url.protocol !== "http:" && url.protocol !== "https:") return;
        return url.href;
    } catch {
        return;
    }
}
