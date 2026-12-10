import type { Size } from "./types";

/**
 * A box laid out exactly like the site's board wrapper, for everything we
 * draw over the board (overlay, refresh snapshot, outline, loading image).
 *
 * The site sizes its board canvas with an aspect-ratio box, but its loading
 * image (and, before, our own canvases) with `object-fit: contain`. Firefox
 * rounds the two differently, and the site's zoom transform magnifies the
 * difference to a visible offset. Using the same CSS as the wrapper keeps
 * every layer on the board's pixel grid.
 */
export class BoardFrame {
    readonly element = createFrameElement();
    #size?: Size;

    /**
     * Our copy of the site's loading image, drawn into a canvas so that it
     * is the same kind of layer as the overlay above it, in the same box.
     */
    #image = createImageCanvas();
    /** The site's image as last passed in, and the one we replaced. */
    #candidate?: HTMLImageElement;
    #siteImage?: HTMLImageElement;
    #siteImageVisibility = "";
    #siteImageObserver = new MutationObserver(() => this.#copyImage());

    constructor(parent: HTMLElement) {
        this.element.appendChild(this.#image);
        parent.appendChild(this.element);
    }

    /** Adds a layer; later layers are drawn above earlier ones. */
    add(layer: HTMLElement): void {
        Object.assign(layer.style, {
            position: "absolute",
            inset: "0",
            width: "100%",
            height: "100%",
        });
        this.element.appendChild(layer);
    }

    /** The board size in board pixels, or undefined while unknown. */
    setSize(size: Size | undefined): void {
        this.#size = size && size.width > 0 && size.height > 0 ? size : undefined;

        if (this.#size) {
            this.element.style.aspectRatio = `${this.#size.width} / ${this.#size.height}`;
            this.element.style.display = "block";
        } else {
            this.element.style.display = "none";
        }

        this.syncImage(this.#candidate);
    }

    /**
     * Shows the site's loading image (if any) in the frame instead of where
     * the site puts it. Until the board size is known, the site's own image
     * stays as it is.
     */
    syncImage(siteImage: HTMLImageElement | undefined): void {
        this.#candidate = siteImage;
        const replace = siteImage?.isConnected === true && this.#size !== undefined;
        const next = replace ? siteImage : undefined;

        if (next !== this.#siteImage) {
            this.#releaseSiteImage();

            if (next) {
                this.#siteImage = next;
                this.#siteImageVisibility = next.style.visibility;
                next.style.visibility = "hidden";
                next.addEventListener("load", this.#copyImage);
                this.#siteImageObserver.observe(next, {
                    attributes: true,
                    attributeFilter: ["src", "srcset"],
                });
            }
        }

        this.#copyImage();
    }

    destroy(): void {
        this.#candidate = undefined;
        this.#releaseSiteImage();
        this.element.remove();
    }

    #copyImage = (): void => {
        const siteImage = this.#siteImage;
        const image = this.#image;

        // Until the new image has loaded, keep showing the last copy.
        if (!siteImage) {
            image.style.display = "none";
            return;
        }
        if (!siteImage.complete || siteImage.naturalWidth <= 0) return;

        try {
            image.width = siteImage.naturalWidth;
            image.height = siteImage.naturalHeight;
            image.getContext("2d")?.drawImage(siteImage, 0, 0);
            image.style.display = "block";
        } catch (error) {
            // Can't copy it: show the site's own image instead.
            console.warn("[Ludwig] Could not copy the board image:", error);
            this.#releaseSiteImage();
            image.style.display = "none";
        }
    };

    #releaseSiteImage(): void {
        this.#siteImageObserver.disconnect();

        if (this.#siteImage) {
            this.#siteImage.removeEventListener("load", this.#copyImage);
            this.#siteImage.style.visibility = this.#siteImageVisibility;
            this.#siteImage = undefined;
        }
    }
}

function createFrameElement(): HTMLDivElement {
    const element = document.createElement("div");
    element.className = "ludwig-board-frame";

    // The same rules as the site's wrapper (Tailwind's
    // "absolute inset-0 m-auto max-h-full max-w-full" plus aspect-ratio).
    Object.assign(element.style, {
        position: "absolute",
        inset: "0",
        margin: "auto",
        maxWidth: "100%",
        maxHeight: "100%",
        display: "none",
        pointerEvents: "none",
        imageRendering: "pixelated",
        zIndex: "2147483646",
    });

    return element;
}

function createImageCanvas(): HTMLCanvasElement {
    const image = document.createElement("canvas");
    image.className = "ludwig-board-image";

    Object.assign(image.style, {
        position: "absolute",
        inset: "0",
        display: "none",
        width: "100%",
        height: "100%",
        imageRendering: "pixelated",
    });

    return image;
}
