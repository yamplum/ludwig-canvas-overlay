// Pure drawing helpers for the overlay canvas. The overlay is a scaled-up
// copy of the board: board pixel (x, y) covers the overlay rectangle
// [x * scaleX, (x + 1) * scaleX) x [y * scaleY, (y + 1) * scaleY).

import type {
    FocusDimMode,
    FocusHighlight,
    RenderedTemplate,
    Size,
    TemplateDisplayMode,
} from "./types";

/** Marks board pixels no template covers in the ownership array. */
export const UNOWNED = -1;

/**
 * Calls `visit` for every opaque template pixel that lands on the board,
 * with its board coordinates and the index of its RGBA data.
 */
export function forEachBoardPixel(
    item: RenderedTemplate,
    board: Size,
    visit: (boardX: number, boardY: number, dataIndex: number) => void,
): void {
    const { template, pixels } = item;
    const { data } = pixels;

    for (let y = 0; y < pixels.height; y++) {
        const boardY = template.y + y;
        if (boardY < 0 || boardY >= board.height) continue;

        for (let x = 0; x < pixels.width; x++) {
            const boardX = template.x + x;
            if (boardX < 0 || boardX >= board.width) continue;

            const dataIndex = (y * pixels.width + x) * 4;
            if (data[dataIndex + 3] === 0) continue;

            visit(boardX, boardY, dataIndex);
        }
    }
}

/**
 * For each board pixel, the index of the template that owns it (earlier
 * templates win where they overlap), or UNOWNED.
 */
export function buildPixelOwnership(
    rendered: RenderedTemplate[],
    board: Size,
): Int32Array {
    const owners = new Int32Array(board.width * board.height).fill(UNOWNED);

    rendered.forEach((item, templateIndex) => {
        forEachBoardPixel(item, board, (boardX, boardY) => {
            const boardIndex = boardY * board.width + boardX;
            if (owners[boardIndex] === UNOWNED) owners[boardIndex] = templateIndex;
        });
    });

    return owners;
}

export function countOwnedPixels(owners: Int32Array): number {
    let count = 0;
    for (const owner of owners) if (owner !== UNOWNED) count++;
    return count;
}

/** The opaque template pixel at a board position, if any. */
export function templatePixelAt(
    rendered: RenderedTemplate[],
    boardX: number,
    boardY: number,
): { item: RenderedTemplate; rgb: [number, number, number] } | undefined {
    for (const item of rendered) {
        const { pixels } = item;
        const localX = boardX - item.template.x;
        const localY = boardY - item.template.y;

        if (
            localX < 0 ||
            localY < 0 ||
            localX >= pixels.width ||
            localY >= pixels.height
        ) {
            continue;
        }

        const index = (localY * pixels.width + localX) * 4;
        if (pixels.data[index + 3] === 0) continue;

        return {
            item,
            rgb: [
                pixels.data[index],
                pixels.data[index + 1],
                pixels.data[index + 2],
            ],
        };
    }

    return undefined;
}

export interface PaintOptions {
    focusMode: boolean;
    displayMode: TemplateDisplayMode;
    dimMode: FocusDimMode;
    highlight: FocusHighlight;
}

/**
 * Redraws the whole overlay. `wrong` marks the board pixels that don't match
 * their template, when the board could be read: those get a dark ring, and
 * in focus mode can be the only pixels left undimmed.
 */
export function paintOverlay(
    context: CanvasRenderingContext2D,
    board: Size,
    rendered: RenderedTemplate[],
    owners: Int32Array,
    { focusMode, displayMode, dimMode, highlight }: PaintOptions,
    wrong?: Uint8Array,
): void {
    const onlyRemaining = focusMode && highlight === "remaining" && wrong !== undefined;

    const { width, height } = context.canvas;
    const scaleX = width / board.width;
    const scaleY = height / board.height;

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);

    if (focusMode) {
        // Dim everything, then cut the template areas (or only the pixels
        // still to place) back out.
        context.fillStyle =
            dimMode === "full" ? "rgba(0, 0, 0, 1)" : "rgba(0, 0, 0, 0.55)";
        context.fillRect(0, 0, width, height);

        for (let boardIndex = 0; boardIndex < owners.length; boardIndex++) {
            if (owners[boardIndex] === UNOWNED) continue;
            if (onlyRemaining && !wrong[boardIndex]) continue;

            const { left, top, w, h } = cellRect(
                boardIndex % board.width,
                Math.floor(boardIndex / board.width),
                scaleX,
                scaleY,
            );
            context.clearRect(left, top, w, h);
        }
    }

    if (displayMode === "off") return;

    rendered.forEach((item, templateIndex) => {
        const { data } = item.pixels;

        forEachBoardPixel(item, board, (boardX, boardY, dataIndex) => {
            const boardIndex = boardY * board.width + boardX;
            if (owners[boardIndex] !== templateIndex) return;

            const isWrong = wrong?.[boardIndex] === 1;
            if (onlyRemaining && !isWrong) return;

            const { left, top, w, h } =
                displayMode === "full"
                    ? cellRect(boardX, boardY, scaleX, scaleY)
                    : centeredSquare(boardX, boardY, scaleX, scaleY);

            if (isWrong && displayMode !== "full") {
                context.fillStyle = "#000";
                context.fillRect(left - 1, top - 1, w + 2, h + 2);
            }

            context.fillStyle = `rgba(${data[dataIndex]}, ${data[dataIndex + 1]}, ${data[dataIndex + 2]}, ${data[dataIndex + 3] / 255})`;
            context.fillRect(left, top, w, h);
        });
    });
}

/** The overlay rectangle of a board pixel, snapped to whole overlay pixels. */
function cellRect(x: number, y: number, scaleX: number, scaleY: number) {
    const left = Math.round(x * scaleX);
    const top = Math.round(y * scaleY);

    return {
        left,
        top,
        w: Math.max(1, Math.round((x + 1) * scaleX) - left),
        h: Math.max(1, Math.round((y + 1) * scaleY) - top),
    };
}

/** An odd-sized square about half the cell's size, centred in the cell. */
function centeredSquare(x: number, y: number, scaleX: number, scaleY: number) {
    const targetSize = Math.min(scaleX, scaleY) * 0.5;
    const size = Math.max(1, Math.round((targetSize - 1) / 2) * 2 + 1);

    return {
        left: Math.round((x + 0.5) * scaleX - size / 2),
        top: Math.round((y + 0.5) * scaleY - size / 2),
        w: size,
        h: size,
    };
}
