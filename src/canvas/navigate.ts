import type { Bounds } from "../pixels/bounds";
import type { SitePanZoom } from "../site/panZoom";
import { boardToClient } from "./boardGeometry";
import type { Size } from "./types";

/** How much of the visible board the template should fill. */
const FILL = 0.5;
const PAN_FRAMES = 8;
const MAX_ZOOM_STEPS = 40;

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
 * of the board and fills about half of it. Animated over a few frames.
 */
export async function navigateTo(target: NavigationTarget): Promise<void> {
    const { panZoom, boardParent, board, bounds, cancelled } = target;
    const where = () => boardToClient(boardParent, board, bounds);

    // Centre first, so the zoom below happens on screen.
    await panToCentre(target);

    for (let step = 0; step < MAX_ZOOM_STEPS; step++) {
        const rect = where();
        if (!rect || cancelled()) return;

        const view = visibleArea(target);
        const ratio = Math.min(
            (view.width * FILL) / rect.width,
            (view.height * FILL) / rect.height,
        );
        if (Math.abs(Math.log(ratio)) < 0.02) break;

        const scale = panZoom.scale;
        panZoom.zoomAt(rect.x + rect.width / 2, rect.y + rect.height / 2, ratio);

        // The site applies the new view on the next frame. At the zoom limit
        // nothing changes; stop there.
        await nextFrame();
        if (panZoom.scale === scale) break;
    }

    // The zoom limits and the site's pan bounds can leave it off-centre.
    await panToCentre(target);
}

async function panToCentre(target: NavigationTarget): Promise<void> {
    const rect = boardToClient(target.boardParent, target.board, target.bounds);
    if (!rect) return;

    const view = visibleArea(target);
    const dx = view.x + view.width / 2 - (rect.x + rect.width / 2);
    const dy = view.y + view.height / 2 - (rect.y + rect.height / 2);
    if (Math.hypot(dx, dy) < 1) return;

    for (let frame = 0; frame < PAN_FRAMES; frame++) {
        if (target.cancelled()) return;
        target.panZoom.panBy(dx / PAN_FRAMES, dy / PAN_FRAMES);
        await nextFrame();
    }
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
