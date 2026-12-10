import type { Bounds } from "../pixels/bounds";
import type { Size } from "./types";

/** How much the site's zoom (a CSS transform) scales `element` on screen. */
export function screenZoom(element: HTMLElement): number {
    return element.getBoundingClientRect().width / element.clientWidth || 1;
}

/**
 * Where `bounds` (in board pixels) is on screen, in client coordinates.
 * `frame` is an element laid out exactly over the board.
 */
export function boardToClient(
    frame: HTMLElement,
    board: Size,
    bounds: Bounds,
): Bounds | undefined {
    const rect = frame.getBoundingClientRect();
    if (board.width <= 0 || board.height <= 0 || rect.width <= 0) {
        return undefined;
    }

    const scaleX = rect.width / board.width;
    const scaleY = rect.height / board.height;

    return {
        x: rect.left + bounds.x * scaleX,
        y: rect.top + bounds.y * scaleY,
        width: bounds.width * scaleX,
        height: bounds.height * scaleY,
    };
}
