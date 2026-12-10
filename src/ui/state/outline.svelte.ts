import type { Template } from "../../templates/types";

/**
 * Which template to outline on the board: the one whose row is hovered (or
 * focused), else the one the user pinned by clicking its row.
 */
class OutlineState {
    hovered = $state<Template>();
    pinned = $state<Template>();

    get shown(): Template | undefined {
        return this.hovered ?? this.pinned;
    }

    togglePin(template: Template): void {
        this.pinned = this.pinned === template ? undefined : template;
    }

    /** Forgets `template`, e.g. when its row goes away. */
    forget(template: Template): void {
        if (this.hovered === template) this.hovered = undefined;
        if (this.pinned === template) this.pinned = undefined;
    }

    unhover(template: Template): void {
        if (this.hovered === template) this.hovered = undefined;
    }
}

export const outline = new OutlineState();
