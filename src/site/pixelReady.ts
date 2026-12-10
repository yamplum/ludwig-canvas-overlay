import { Timer } from "../lib/timers";
import {
    PIXEL_COOLDOWN_TEXT,
    PIXEL_READY_TEXT,
    PIXEL_STATUS_SELECTOR,
} from "./dom";

type PixelStatus =
    | { ready: true }
    | { ready: false; remainingSeconds: number | undefined };

const COOLDOWN_PATTERN = new RegExp(
    `${PIXEL_COOLDOWN_TEXT}\\s+(\\d+(?::\\d+){0,2})s?`,
);

/** Parses "1:02:03", "2:03" or "45" into seconds. */
function parseDuration(value: string): number {
    return value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/**
 * Anything other than "ready" counts as not ready: the cooldown countdown,
 * but also e.g. a boost or a paused canvas.
 */
function readStatus(text: string): PixelStatus {
    if (text.includes(PIXEL_READY_TEXT)) return { ready: true };

    const match = text.match(COOLDOWN_PATTERN);

    return {
        ready: false,
        remainingSeconds: match ? parseDuration(match[1]) : undefined,
    };
}

/**
 * Calls `onReady` once each time a pixel cooldown ends.
 *
 * The site redraws its countdown with requestAnimationFrame, which browsers
 * pause in background tabs: there the text freezes and "Free pixel ready!"
 * only appears once the tab is visible again. So the time left is read from
 * the countdown and a timer (which keeps running in the background) is set
 * for the end. Seeing "Free pixel ready!" also counts, whichever comes
 * first. Returns a function that stops watching.
 */
export function watchPixelReady(onReady: () => void): () => void {
    const timer = new Timer();
    let lastText: string | undefined;
    /** A not-ready state was seen and its end hasn't been reported yet. */
    let armed = false;

    function reportReady() {
        timer.clear();
        if (!armed) return;

        armed = false;
        onReady();
    }

    function update() {
        const container = document.querySelector(PIXEL_STATUS_SELECTOR);
        if (!container) return;

        // Only react to changes of the status itself. While the countdown is
        // frozen in a background tab, other page updates must not re-arm it.
        const text = container.textContent ?? "";
        if (text === lastText) return;
        lastText = text;

        const status = readStatus(text);

        if (status.ready) {
            reportReady();
            return;
        }

        armed = true;

        if (status.remainingSeconds === undefined) {
            timer.clear();
        } else {
            // The countdown rounds up, so this is at most a second late.
            timer.at(Date.now() / 1000 + status.remainingSeconds, reportReady, 250);
        }
    }

    update();

    const observer = new MutationObserver(update);
    observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
    });

    return () => {
        observer.disconnect();
        timer.clear();
    };
}
