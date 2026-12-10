import { PIXEL_READY_TEXT, PIXEL_STATUS_SELECTOR } from "./dom";

/** undefined when the status box is not on the page. */
function isPixelReady(): boolean | undefined {
    const container = document.querySelector(PIXEL_STATUS_SELECTOR);
    if (!container) return undefined;

    return [...container.querySelectorAll("p")].some(
        (element) => element.textContent?.trim() === PIXEL_READY_TEXT,
    );
}

/**
 * Calls `onReady` whenever the site switches from "waiting" to "free pixel
 * ready". Returns a function that stops watching.
 */
export function watchPixelReady(onReady: () => void): () => void {
    let wasReady = isPixelReady();

    const observer = new MutationObserver(() => {
        const ready = isPixelReady();
        if (ready === undefined) return;

        if (wasReady === false && ready) onReady();

        wasReady = ready;
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
    });

    return () => observer.disconnect();
}
