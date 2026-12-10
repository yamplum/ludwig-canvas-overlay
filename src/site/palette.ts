import { PALETTE_INPUT_SELECTOR } from "./dom";

type Rgb = [number, number, number];

function parseRgb(value: string): Rgb | null {
    const match = value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!match) return null;

    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** The site's palette button for the given colour, if there is one. */
export function findPaletteInput(
    r: number,
    g: number,
    b: number,
): HTMLInputElement | undefined {
    const inputs = document.querySelectorAll<HTMLInputElement>(
        PALETTE_INPUT_SELECTOR,
    );

    for (const input of inputs) {
        const rgb =
            parseRgb(input.getAttribute("aria-label") ?? "") ??
            parseRgb(getComputedStyle(input).backgroundColor);

        if (rgb && rgb[0] === r && rgb[1] === g && rgb[2] === b) {
            return input;
        }
    }

    return undefined;
}
