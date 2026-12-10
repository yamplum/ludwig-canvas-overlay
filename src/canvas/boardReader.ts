import { isBoardHidden } from "../site/dom";
import type { Size } from "./types";

/**
 * Reads the board's current pixels: from the board canvas once it is shown,
 * or from the site's board image while the canvas is loading.
 */
export class BoardReader {
    #scratch?: CanvasRenderingContext2D | null;

    read(
        canvas: HTMLCanvasElement,
        image: HTMLImageElement | undefined,
        board: Size,
    ): ImageData | undefined {
        const { width, height } = board;

        // Copy into our own canvas before reading: reading the site's canvas
        // directly can make the browser stop GPU-accelerating it.
        let source: CanvasImageSource | undefined;

        if (
            !isBoardHidden(canvas) &&
            canvas.width === width &&
            canvas.height === height
        ) {
            source = canvas;
        } else if (
            image?.complete &&
            image.naturalWidth === width &&
            image.naturalHeight === height
        ) {
            source = image;
        }

        if (!source) return undefined;

        try {
            const context = this.#scratchContext(width, height);
            if (!context) return undefined;

            context.clearRect(0, 0, width, height);
            context.drawImage(source, 0, 0);
            return context.getImageData(0, 0, width, height);
        } catch (error) {
            console.warn("[Ludwig] Could not read the board:", error);
            return undefined;
        }
    }

    #scratchContext(width: number, height: number) {
        this.#scratch ??= document
            .createElement("canvas")
            .getContext("2d", { willReadFrequently: true });

        const canvas = this.#scratch?.canvas;

        if (canvas && (canvas.width !== width || canvas.height !== height)) {
            canvas.width = width;
            canvas.height = height;
        }

        return this.#scratch;
    }
}
