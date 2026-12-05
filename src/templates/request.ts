import { GM_xmlhttpRequest } from "$";

export function fetchText(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url,
            timeout: 15000,

            onload(response) {
                if (response.status < 200 || response.status >= 300) {
                    reject(
                        new Error(
                            `HTTP ${response.status}: ${response.statusText}`,
                        ),
                    );
                    return;
                }

                resolve(response.responseText);
            },

            onerror() {
                reject(new Error("Network request failed"));
            },

            ontimeout() {
                reject(new Error("Request timed out"));
            },
        });
    });
}

export function fetchImageBlobUrl(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "GET",
            url,
            responseType: "arraybuffer",
            timeout: 15000,

            onload(response) {
                if (response.status < 200 || response.status >= 300) {
                    reject(
                        new Error(
                            `HTTP ${response.status}: ${response.statusText}`,
                        ),
                    );
                    return;
                }

                if (!(response.response instanceof ArrayBuffer)) {
                    reject(new Error("Image request returned invalid data"));
                    return;
                }

                const blob = new Blob([response.response]);
                resolve(URL.createObjectURL(blob));
            },

            onerror() {
                reject(new Error("Image network request failed"));
            },

            ontimeout() {
                reject(new Error("Image request timed out"));
            },
        });
    });
}
