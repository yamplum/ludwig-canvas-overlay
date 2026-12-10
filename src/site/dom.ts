// Everything the script knows about the site's markup lives here, so that a
// site update ideally means changing only this file.

/** The board canvas. */
export const BOARD_CANVAS_SELECTOR = "canvas.block.size-full";

/** The box that shows "Free pixel ready!" when the cooldown is over. */
export const PIXEL_STATUS_SELECTOR =
    "div.flex.min-h-7.flex-col.items-center.gap-1.whitespace-nowrap.pt-2.font-poppins.text-sm.font-bold.tabular-nums.text-white";

export const PIXEL_READY_TEXT = "Free pixel ready!";

/**
 * Shown during the cooldown, followed by the time left: "1:02:03", "2:03",
 * or "45s" (seconds rounded up).
 */
export const PIXEL_COOLDOWN_TEXT = "Next free pixel in";

/** Palette colour buttons. */
export const PALETTE_INPUT_SELECTOR = 'input[type="radio"][name="color"]';

export const DONATE_LINK_SELECTOR = 'a[href="/donate?place"]';

/**
 * The board canvas's wrapper gets this class while the board image is
 * being reloaded.
 */
export const BOARD_LOADING_CLASS = "invisible";

/** While the board loads, the site hides the canvas's wrapper. */
export function isBoardHidden(canvas: HTMLCanvasElement): boolean {
    return canvas.parentElement?.classList.contains(BOARD_LOADING_CLASS) === true;
}

/**
 * Whether a board canvas size means the board hasn't loaded: the site uses
 * 16x9 until it knows the real size.
 */
export function isPlaceholderBoardSize(width: number, height: number): boolean {
    return width <= 0 || height <= 0 || (width === 16 && height === 9);
}
