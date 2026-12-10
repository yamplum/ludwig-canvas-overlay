export interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** The smallest rectangle holding every non-transparent pixel, if any. */
export function opaqueBounds(pixels: ImageData): Bounds | undefined {
    const { width, height, data } = pixels;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] === 0) continue;

            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            bottom = y;
        }
    }

    if (right < 0) return undefined;

    return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
