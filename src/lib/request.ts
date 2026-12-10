import { GM_xmlhttpRequest } from "$";

const REQUEST_TIMEOUT_MS = 15_000;

const NO_CACHE_HEADERS = {
    "Cache-Control": "no-cache, no-store, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
};

/**
 * GET request through the userscript manager, which (unlike fetch) is not
 * subject to the page's CORS policy. Rejects on non-2xx responses.
 */
function gmGet(
    url: string,
    options: {
        responseType?: "arraybuffer";
        headers?: Record<string, string>;
    } = {},
): Promise<{ responseText: string; response: unknown }> {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url,
            ...options,
            timeout: REQUEST_TIMEOUT_MS,

            onload(response) {
                if (response.status >= 200 && response.status < 300) {
                    resolve(response);
                } else {
                    reject(
                        new Error(
                            `HTTP ${response.status}: ${response.statusText}`,
                        ),
                    );
                }
            },

            onerror() {
                reject(new Error(`Network request failed: ${url}`));
            },

            ontimeout() {
                reject(new Error(`Request timed out: ${url}`));
            },
        });
    });
}

export async function fetchText(
    url: string,
    options: { forceRefresh?: boolean } = {},
): Promise<string> {
    const response = await gmGet(url, {
        headers: options.forceRefresh ? NO_CACHE_HEADERS : undefined,
    });

    return response.responseText;
}

export async function fetchImage(url: string): Promise<ImageBitmap> {
    const { response } = await gmGet(url, { responseType: "arraybuffer" });

    if (!(response instanceof ArrayBuffer)) {
        throw new Error(`Image request returned invalid data: ${url}`);
    }

    try {
        return await createImageBitmap(new Blob([response]));
    } catch {
        throw new Error(`Failed to decode template image: ${url}`);
    }
}
