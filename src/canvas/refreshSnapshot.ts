import { BOARD_LOADING_CLASS, isPlaceholderBoardSize } from "../site/dom";

/**
 * "Prevent canvas flashing": while the site reloads the board it hides the
 * board canvas. This shows a frozen copy of the last frame in its place.
 *
 * The copy is taken when the board gets hidden. On first load there is
 * nothing to copy (the canvas still has its placeholder size), so the site's
 * own loading image shows as usual.
 */
export class RefreshSnapshot {
    #canvas = createSnapshotCanvas();
    #wasLoading: boolean;
    /** Whether the snapshot holds the board as it was when it got hidden. */
    #hasFrame = false;

    constructor(
        parent: HTMLElement,
        private readonly source: HTMLCanvasElement,
    ) {
        this.#wasLoading = this.#isLoading();
        parent.appendChild(this.#canvas);
    }

    /** Call whenever the board may have been hidden or shown again. */
    sync(enabled: boolean): void {
        const loading = this.#isLoading();

        if (!loading) {
            this.#hasFrame = false;
        } else if (!this.#wasLoading) {
            this.#hasFrame = this.#capture();
        }

        this.#wasLoading = loading;
        this.#canvas.style.display = enabled && this.#hasFrame ? "block" : "none";
    }

    destroy(): void {
        this.#canvas.remove();
    }

    #isLoading(): boolean {
        return (
            this.source.parentElement?.classList.contains(
                BOARD_LOADING_CLASS,
            ) === true
        );
    }

    /** Copies the board canvas. Returns false if there was no board to copy. */
    #capture(): boolean {
        const { width, height } = this.source;
        if (isPlaceholderBoardSize(width, height)) return false;

        try {
            this.#canvas.width = width;
            this.#canvas.height = height;

            const context = this.#canvas.getContext("2d");
            if (!context) return false;

            context.drawImage(this.source, 0, 0);
            return true;
        } catch (error) {
            console.warn("[Ludwig] Could not capture canvas before refresh:", error);
            return false;
        }
    }
}

function createSnapshotCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.className = "ludwig-refresh-snapshot";

    Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center",
        pointerEvents: "none",
        imageRendering: "pixelated",
        zIndex: "2147483645",
        display: "none",
    });

    return canvas;
}
