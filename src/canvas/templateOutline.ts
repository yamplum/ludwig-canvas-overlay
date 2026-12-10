import type { Template } from "../templates/types";
import type { Bounds } from "../pixels/bounds";
import { screenZoom } from "./boardGeometry";
import { templateBounds } from "./templateBounds";
import type { Size } from "./types";

/** Outlines one template on the board. Lives in the board frame, so its
 * position is a plain fraction of the frame. */
export class TemplateOutline {
    #element = createOutlineElement();
    /** Bumped on every show, so a slow load can't show a stale outline. */
    #version = 0;
    #bounds?: Bounds;

    constructor(
        private readonly frame: HTMLElement,
        private readonly board: () => Size,
    ) {
        frame.appendChild(this.#element);
    }

    async show(template: Template | undefined): Promise<void> {
        const version = ++this.#version;
        const bounds = template && (await templateBounds(template));
        if (version !== this.#version) return;

        this.#bounds = bounds;
        this.refresh();
    }

    /** Re-places the outline, e.g. after the view was zoomed. */
    refresh(): void {
        const board = this.board();
        const bounds = this.#bounds;

        if (!bounds || board.width <= 0 || board.height <= 0) {
            this.#element.style.display = "none";
            return;
        }

        // The site zooms with a CSS transform; keep the lines ~2 screen px.
        const line = 2 / screenZoom(this.frame);
        const percent = (value: number, total: number) => `${(value / total) * 100}%`;
        const shadows = [`0 0 0 ${line}px #fff`, `0 0 0 ${line * 2}px #000`];

        Object.assign(this.#element.style, {
            display: "block",
            left: percent(bounds.x, board.width),
            top: percent(bounds.y, board.height),
            width: percent(bounds.width, board.width),
            height: percent(bounds.height, board.height),
            boxShadow: shadows.join(", "),
        });
    }

    destroy(): void {
        this.#version++;
        this.#element.remove();
    }
}

function createOutlineElement(): HTMLDivElement {
    const element = document.createElement("div");
    element.className = "ludwig-template-outline";

    Object.assign(element.style, {
        position: "absolute",
        display: "none",
        pointerEvents: "none",
    });

    return element;
}
