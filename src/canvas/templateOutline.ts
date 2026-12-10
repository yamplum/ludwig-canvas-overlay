import type { Template } from "../templates/types";
import type { Bounds } from "../pixels/bounds";
import { boardToLocal, screenZoom } from "./boardGeometry";
import { templateBounds } from "./templateBounds";
import type { Size } from "./types";

/**
 * Outlines one template on the board, optionally dimming the rest so the
 * template is easy to find.
 */
export class TemplateOutline {
    #element = createOutlineElement();
    /** Bumped on every show, so a slow load can't show a stale outline. */
    #version = 0;
    #shown?: { bounds: Bounds; dim: boolean };

    constructor(
        private readonly parent: HTMLElement,
        private readonly board: () => Size,
    ) {
        parent.appendChild(this.#element);
    }

    async show(template: Template | undefined, dim: boolean): Promise<void> {
        const version = ++this.#version;
        const bounds = template && (await templateBounds(template));
        if (version !== this.#version) return;

        this.#shown = bounds && { bounds, dim };
        this.refresh();
    }

    /** Re-places the outline, e.g. after the view was zoomed. */
    refresh(): void {
        const local =
            this.#shown &&
            boardToLocal(this.parent, this.board(), this.#shown.bounds);

        if (!this.#shown || !local) {
            this.#element.style.display = "none";
            return;
        }

        // The site zooms with a CSS transform; keep the lines ~2 screen px.
        const line = 2 / screenZoom(this.parent);
        const shadows = [`0 0 0 ${line}px #fff`, `0 0 0 ${line * 2}px #000`];
        if (this.#shown.dim) shadows.push("0 0 0 100000px rgba(0, 0, 0, 0.45)");

        Object.assign(this.#element.style, {
            display: "block",
            left: `${local.x}px`,
            top: `${local.y}px`,
            width: `${local.width}px`,
            height: `${local.height}px`,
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
        zIndex: "2147483647",
    });

    return element;
}
