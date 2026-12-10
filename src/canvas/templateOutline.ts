import type { Template } from "../templates/types";
import { getFrameIndex, getFrameWidth } from "../templates/animation";
import { getTemplatePixels } from "../pixels/templatePixels";
import { opaqueBounds, type Bounds } from "../pixels/bounds";
import type { Size } from "./types";

/**
 * Outlines one template on the board and dims the rest, so the user can
 * find it (used while hovering its row in the panel).
 */
export class TemplateOutline {
    #element = createOutlineElement();
    /** Bumped on every show/hide, so a slow load can't show a stale outline. */
    #version = 0;

    constructor(
        private readonly parent: HTMLElement,
        private readonly board: () => Size,
    ) {
        parent.appendChild(this.#element);
    }

    async show(template: Template | undefined): Promise<void> {
        const version = ++this.#version;

        if (!template) {
            this.#element.style.display = "none";
            return;
        }

        const bounds = await templateBounds(template);
        if (version !== this.#version) return;

        if (bounds) this.#place(bounds);
        this.#element.style.display = bounds ? "block" : "none";
    }

    destroy(): void {
        this.#version++;
        this.#element.remove();
    }

    /** Positions the outline over `bounds` (in board pixels). */
    #place(bounds: Bounds): void {
        const board = this.board();
        const width = this.parent.clientWidth;
        const height = this.parent.clientHeight;
        if (board.width <= 0 || width <= 0 || height <= 0) return;

        // The board is drawn "contain"-fitted and centred in the parent.
        const scale = Math.min(width / board.width, height / board.height);
        const left = (width - board.width * scale) / 2;
        const top = (height - board.height * scale) / 2;

        // The site zooms with a CSS transform; keep the outline ~2 screen px.
        const zoom = this.parent.getBoundingClientRect().width / width || 1;
        const line = 2 / zoom;

        Object.assign(this.#element.style, {
            left: `${left + bounds.x * scale}px`,
            top: `${top + bounds.y * scale}px`,
            width: `${bounds.width * scale}px`,
            height: `${bounds.height * scale}px`,
            boxShadow: [
                `0 0 0 ${line}px #fff`,
                `0 0 0 ${line * 2}px #000`,
                "0 0 0 100000px rgba(0, 0, 0, 0.45)",
            ].join(", "),
        });
    }
}

/** The board area covered by a template's current frame, over all layers. */
async function templateBounds(template: Template): Promise<Bounds | undefined> {
    const frame = getFrameIndex(template, Date.now() / 1000);
    const layers = await Promise.all(
        template.sources.map((url) =>
            getTemplatePixels(url, frame, getFrameWidth(template)).catch(
                () => null,
            ),
        ),
    );

    let union: { left: number; top: number; right: number; bottom: number } | undefined;

    for (const pixels of layers) {
        const bounds = pixels && opaqueBounds(pixels);
        if (!bounds) continue;

        const left = template.x + bounds.x;
        const top = template.y + bounds.y;
        const right = left + bounds.width;
        const bottom = top + bounds.height;

        union = union
            ? {
                  left: Math.min(union.left, left),
                  top: Math.min(union.top, top),
                  right: Math.max(union.right, right),
                  bottom: Math.max(union.bottom, bottom),
              }
            : { left, top, right, bottom };
    }

    return (
        union && {
            x: union.left,
            y: union.top,
            width: union.right - union.left,
            height: union.bottom - union.top,
        }
    );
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
