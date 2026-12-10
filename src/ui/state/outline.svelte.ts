import type { Template } from "../../templates/types";

/**
 * Which template to outline on the board: the one whose row is hovered (or
 * focused), else the one the user clicked (pinned).
 */
class OutlineState {
    hovered = $state<Template>();
    pinned = $state<Template>();

    /** Moves the board view to a template; set by the app. */
    navigate?: (template: Template) => void;

    get shown(): Template | undefined {
        return this.hovered ?? this.pinned;
    }

    /** Hovering dims the rest of the board to help find the template; a
     * pinned outline doesn't, so the board stays usable. */
    get dim(): boolean {
        return this.hovered !== undefined && this.hovered !== this.pinned;
    }

    /** Clicking a row: go to its template and pin it, or unpin it. */
    toggle(template: Template): void {
        if (this.pinned === template) {
            this.pinned = undefined;
            return;
        }

        this.pinned = template;
        this.navigate?.(template);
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
