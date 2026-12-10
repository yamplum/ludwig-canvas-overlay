import { BOARD_LOADING_CLASS } from "../site/dom";

/**
 * "Prevent canvas flashing": while the site reloads the board it hides the
 * board canvas. This shows a frozen copy of the last frame in its place.
 */
export class RefreshSnapshot {
    #canvas = createSnapshotCanvas();
    #wasLoading: boolean;
    /** The first load also hides the board; only later loads count. */
    #refreshStarted = false;

    constructor(
        parent: HTMLElement,
        private readonly source: HTMLCanvasElement,
    ) {
        this.#wasLoading = this.#isLoading();
        parent.appendChild(this.#canvas);
    }

    /** Call when the board wrapper's class changes, then call sync(). */
    handleWrapperClassChange(initialLoadComplete: boolean): void {
        const loading = this.#isLoading();

        if (loading && !this.#wasLoading && initialLoadComplete) {
            this.#refreshStarted = true;
        }

        this.#wasLoading = loading;
    }

    /** Shows or hides the snapshot to match the board's current state. */
    sync(enabled: boolean): void {
        const style = this.#canvas.style;

        if (enabled && this.#refreshStarted && this.#isLoading()) {
            if (style.display !== "block") this.#capture();
            style.display = "block";
        } else {
            style.display = "none";
        }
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

    #capture(): void {
        const { width, height } = this.source;
        if (width <= 0 || height <= 0) return;

        try {
            this.#canvas.width = width;
            this.#canvas.height = height;

            const context = this.#canvas.getContext("2d");
            if (!context) return;

            context.clearRect(0, 0, width, height);
            context.drawImage(this.source, 0, 0, width, height);
        } catch (error) {
            console.warn("[Ludwig] Could not capture canvas before refresh:", error);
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
