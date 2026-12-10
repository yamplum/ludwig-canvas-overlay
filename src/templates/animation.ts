import type { Template } from "./types";

/**
 * Animation fields of a template, validated. Animations are one-shot: once
 * the final frame is reached it stays up indefinitely.
 */
export interface TemplateAnimation {
    frameCount: number;
    frameWidth?: number;
    /** Present only when both secondsPerFrame and startTimestamp are valid. */
    timing?: {
        secondsPerFrame: number;
        startTimestamp: number;
    };
}

function isPositive(value: number | undefined): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Returns undefined for templates that are not animated. */
export function getAnimation(template: Template): TemplateAnimation | undefined {
    const { frameCount, frameWidth, secondsPerFrame, startTimestamp } =
        template;

    if (
        frameCount === undefined ||
        !Number.isInteger(frameCount) ||
        frameCount <= 1
    ) {
        return undefined;
    }

    return {
        frameCount,
        frameWidth: isPositive(frameWidth) ? frameWidth : undefined,
        timing:
            isPositive(secondsPerFrame) &&
            typeof startTimestamp === "number" &&
            Number.isFinite(startTimestamp)
                ? { secondsPerFrame, startTimestamp }
                : undefined,
    };
}

/** Width of a single frame, or undefined to use the whole image. */
export function getFrameWidth(template: Template): number | undefined {
    return getAnimation(template)?.frameWidth;
}

/**
 * Index of the frame that should be shown at `nowSeconds` (a Unix timestamp
 * in seconds). Templates without a usable animation always show frame 0.
 */
export function getFrameIndex(template: Template, nowSeconds: number): number {
    const animation = getAnimation(template);

    if (!animation?.timing || animation.frameWidth === undefined) return 0;

    const { secondsPerFrame, startTimestamp } = animation.timing;

    if (nowSeconds < startTimestamp) return 0;

    const elapsedFrames = Math.floor(
        (nowSeconds - startTimestamp) / secondsPerFrame,
    );

    return Math.min(animation.frameCount - 1, Math.max(0, elapsedFrames));
}

/**
 * Unix timestamp (seconds) of the next frame change after `nowSeconds`, or
 * undefined if the template will not change frame again.
 */
export function getNextFrameTimestamp(
    template: Template,
    nowSeconds: number,
): number | undefined {
    const animation = getAnimation(template);

    if (!animation?.timing || animation.frameWidth === undefined) {
        return undefined;
    }

    const { secondsPerFrame, startTimestamp } = animation.timing;

    // Frame 0 is also shown before the start, so this holds then too.
    const currentFrame = getFrameIndex(template, nowSeconds);
    if (currentFrame >= animation.frameCount - 1) return undefined;

    return startTimestamp + (currentFrame + 1) * secondsPerFrame;
}

/** Earliest upcoming frame change across `templates`, if any. */
export function getEarliestFrameChange(
    templates: Iterable<Template>,
    nowSeconds: number,
): number | undefined {
    let earliest: number | undefined;

    for (const template of templates) {
        const next = getNextFrameTimestamp(template, nowSeconds);

        if (next !== undefined && (earliest === undefined || next < earliest)) {
            earliest = next;
        }
    }

    return earliest;
}

// setTimeout stores its delay as a signed 32-bit integer: anything above
// ~24.8 days overflows and fires immediately. Waking up early is harmless
// because callers recompute the next boundary when the timer fires.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Schedules `callback` shortly after the Unix timestamp `atSeconds`.
 * Returns the timer id.
 */
export function setTimeoutAt(
    callback: () => void,
    atSeconds: number,
    slackMs = 0,
): number {
    const delay = Math.max(0, atSeconds * 1000 - Date.now()) + slackMs;
    return window.setTimeout(callback, Math.min(delay, MAX_TIMEOUT_MS));
}
