import type { Bounds } from "../pixels/bounds";
import type { SitePanZoom } from "../site/panZoom";
import { boardToClient } from "./boardGeometry";
import type { Size } from "./types";

/** How much of the visible board the template should fill. */
const FILL = 0.5;
const DURATION_MS = 700;
/** Frames allowed after the animation to catch up (one wheel step zooms at
 * most 25%), or to find the site's zoom limit or pan bounds stop us. */
const SETTLE_FRAMES = 12;

export interface NavigationTarget {
    panZoom: SitePanZoom;
    /** The element the board is drawn in. */
    boardParent: HTMLElement;
    board: Size;
    /** The area to show, in board pixels. */
    bounds: Bounds;
    /** Width covered by our panel on the right of the screen. */
    obscuredRight: number;
    /** Returns true once a newer navigation has started. */
    cancelled: () => boolean;
}

/**
 * Pans and zooms the site's view so `bounds` is centred in the visible part
 * of the board and fills about half of it, animated with an ease-in-out.
 *
 * We can only move the view relative to where it is, so every frame we
 * measure where the template is now, zoom around it to the scale it should
 * have at this point of the animation, and pan it toward where it should be.
 */
export async function navigateTo(target: NavigationTarget): Promise<void> {
    const { panZoom, cancelled } = target;
    const start = templateRect(target);
    if (!start) return;

    const view = visibleArea(target);
    const startCentre = centre(start);
    const endCentre = centre(view);
    const startScale = panZoom.scale;
    // The site clamps the zoom to its limits; we just stop gaining there.
    const zoom = Math.min(
        (view.width * FILL) / start.width,
        (view.height * FILL) / start.height,
    );

    const duration = prefersReducedMotion() ? 0 : DURATION_MS;
    const startTime = performance.now();
    let settleFrames = 0;

    for (;;) {
        if (cancelled()) return;

        const elapsed = performance.now() - startTime;
        const t = duration > 0 ? Math.min(1, elapsed / duration) : 1;
        const progress = easeInOut(t);

        const rect = templateRect(target);
        if (!rect) return;

        const scale = startScale * zoom ** progress;
        const here = centre(rect);
        panZoom.zoomAt(here.x, here.y, scale / panZoom.scale);

        // Zooming around the template's centre leaves it in place, so the
        // pan needed is the same before and after the zoom.
        panZoom.panBy(
            startCentre.x + (endCentre.x - startCentre.x) * progress - here.x,
            startCentre.y + (endCentre.y - startCentre.y) * progress - here.y,
        );

        await nextFrame();

        if (t >= 1) {
            if (isSettled(target, endCentre, startScale * zoom)) return;
            if (++settleFrames > SETTLE_FRAMES) return;
        }
    }
}

function isSettled(
    target: NavigationTarget,
    endCentre: { x: number; y: number },
    endScale: number,
): boolean {
    const rect = templateRect(target);
    if (!rect) return true;

    const here = centre(rect);
    const scaleDone = Math.abs(Math.log(target.panZoom.scale / endScale)) < 0.01;

    return scaleDone && Math.hypot(here.x - endCentre.x, here.y - endCentre.y) < 2;
}

function templateRect(target: NavigationTarget): Bounds | undefined {
    return boardToClient(target.boardParent, target.board, target.bounds);
}

function centre(rect: Bounds): { x: number; y: number } {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function easeInOut(t: number): number {
    return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

function prefersReducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The part of the board's area on screen that isn't under our panel. */
function visibleArea({ panZoom, obscuredRight }: NavigationTarget): Bounds {
    const rect = panZoom.viewport;
    const left = Math.max(rect.left, 0);
    const top = Math.max(rect.top, 0);
    const right = Math.min(rect.right, window.innerWidth - obscuredRight);
    const bottom = Math.min(rect.bottom, window.innerHeight);

    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
    };
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
