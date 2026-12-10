import type { Template } from "../templates/types";
import type { Bounds } from "../pixels/bounds";
import { boardToLocal, screenZoom } from "./boardGeometry";
import { templateBounds } from "./templateBounds";
import type { Size } from "./types";

/** Outlines one template on the board. */
export class TemplateOutline {
    #element = createOutlineElement();
    /** Bumped on every show, so a slow load can't show a stale outline. */
    #version = 0;
    #bounds?: Bounds;

    constructor(
        private readonly parent: HTMLElement,
        private readonly board: () => Size,
    ) {
        parent.appendChild(this.#element);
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
        const local =
            this.#bounds && boardToLocal(this.parent, this.board(), this.#bounds);

        if (!local) {
            this.#element.style.display = "none";
            return;
        }

        // The site zooms with a CSS transform; keep the lines ~2 screen px.
        const line = 2 / screenZoom(this.parent);
        const shadows = [`0 0 0 ${line}px #fff`, `0 0 0 ${line * 2}px #000`];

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
