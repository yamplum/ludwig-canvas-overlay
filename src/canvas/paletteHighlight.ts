/**
 * A small ring drawn over one of the site's palette buttons, following it
 * as the page scrolls or resizes.
 */
export class PaletteHighlight {
    #element = createRing();
    #input?: HTMLInputElement;

    constructor() {
        document.body.appendChild(this.#element);
        window.addEventListener("scroll", this.#reposition, true);
        window.addEventListener("resize", this.#reposition);
    }

    show(input: HTMLInputElement): void {
        this.#input = input;
        this.#reposition();
    }

    clear(): void {
        this.#input = undefined;
        this.#element.style.display = "none";
    }

    destroy(): void {
        window.removeEventListener("scroll", this.#reposition, true);
        window.removeEventListener("resize", this.#reposition);
        this.#element.remove();
    }

    #reposition = (): void => {
        const input = this.#input;

        if (!input?.isConnected) {
            this.clear();
            return;
        }

        const rect = input.getBoundingClientRect();

        if (rect.width <= 0 || rect.height <= 0) {
            this.#element.style.display = "none";
            return;
        }

        const size = Math.max(
            6,
            Math.min(14, rect.width * 0.65, rect.height * 0.65),
        );

        Object.assign(this.#element.style, {
            display: "block",
            width: `${size}px`,
            height: `${size}px`,
            left: `${rect.left + (rect.width - size) / 2}px`,
            top: `${rect.top + (rect.height - size) / 2}px`,
        });
    };
}

function createRing(): HTMLDivElement {
    const ring = document.createElement("div");

    Object.assign(ring.style, {
        position: "fixed",
        display: "none",
        pointerEvents: "none",
        boxSizing: "border-box",
        border: "2px solid white",
        borderRadius: "50%",
        background: "radial-gradient(circle, white 0 2px, transparent 2.5px)",
        boxShadow: "0 0 0 1px black",
        zIndex: "2147483647",
    });

    return ring;
}
