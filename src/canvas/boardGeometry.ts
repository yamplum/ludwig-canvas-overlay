import type { Bounds } from "../pixels/bounds";
import type { Size } from "./types";

/**
 * Where `bounds` (in board pixels) is inside `parent`, in the parent's own
 * CSS pixels (before any CSS transform). The board is drawn
 * "contain"-fitted and centred in the parent.
 */
export function boardToLocal(
    parent: HTMLElement,
    board: Size,
    bounds: Bounds,
): Bounds | undefined {
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    if (board.width <= 0 || board.height <= 0 || width <= 0 || height <= 0) {
        return undefined;
    }

    const scale = Math.min(width / board.width, height / board.height);
    const left = (width - board.width * scale) / 2;
    const top = (height - board.height * scale) / 2;

    return {
        x: left + bounds.x * scale,
        y: top + bounds.y * scale,
        width: bounds.width * scale,
        height: bounds.height * scale,
    };
}

/** How much the site's zoom (a CSS transform) scales `element` on screen. */
export function screenZoom(element: HTMLElement): number {
    return element.getBoundingClientRect().width / element.clientWidth || 1;
}

/** Where `bounds` (in board pixels) is on screen, in client coordinates. */
export function boardToClient(
    parent: HTMLElement,
    board: Size,
    bounds: Bounds,
): Bounds | undefined {
    const local = boardToLocal(parent, board, bounds);
    if (!local) return undefined;

    const rect = parent.getBoundingClientRect();
    const zoom = rect.width / parent.clientWidth || 1;

    return {
        x: rect.left + local.x * zoom,
        y: rect.top + local.y * zoom,
        width: local.width * zoom,
        height: local.height * zoom,
    };
}
