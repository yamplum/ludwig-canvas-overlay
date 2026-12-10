import type { Template } from "../../templates/types";

/** The template whose row the pointer (or keyboard focus) is on. */
class HoveredTemplate {
    value = $state<Template>();

    /** Clears the hover, but only if it is still on `template`. */
    clear(template: Template): void {
        if (this.value === template) this.value = undefined;
    }
}

export const hoveredTemplate = new HoveredTemplate();
