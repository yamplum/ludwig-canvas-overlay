import { normalizeHttpUrl } from "../lib/url";

/**
 * Template URLs passed in the page URL, e.g.
 * `/place#charity=https://example.com/template.json` (or `?charity=`).
 * The parameter may repeat.
 */
export function getCharityUrls(location: Location = window.location): string[] {
    const values = [
        ...new URLSearchParams(location.search).getAll("charity"),
        ...new URLSearchParams(location.hash.slice(1)).getAll("charity"),
    ];

    return [
        ...new Set(
            values
                .map((value) => normalizeHttpUrl(value))
                .filter((url) => url !== undefined),
        ),
    ];
}
