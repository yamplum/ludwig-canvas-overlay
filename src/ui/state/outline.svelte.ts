import type { Template } from "../../templates/types";
import { focusMode } from "./settings.svelte";

/** The template outlined on the board: the last one the user clicked. */
class OutlineState {
    pinned = $state<Template>();

    /** Moves the board view to a template; set by the app. */
    navigate?: (template: Template) => void;

    /**
     * Clicking a row: go to its template, outline it and turn on focus mode
     * to show what's left; or, if already outlined, remove the outline.
     */
    toggle(template: Template): void {
        if (this.pinned === template) {
            this.pinned = undefined;
            return;
        }

        this.pinned = template;
        focusMode.value = true;
        this.navigate?.(template);
    }

    /** Forgets `template`, e.g. when its row goes away. */
    forget(template: Template): void {
        if (this.pinned === template) this.pinned = undefined;
    }
}

export const outline = new OutlineState();
