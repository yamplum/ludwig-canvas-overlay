import type { Template } from "../templates/types";

export type TemplateDisplayMode = "off" | "half" | "full";
export type FocusDimMode = "partial" | "full";
/** What focus mode leaves undimmed. */
export type FocusHighlight = "template" | "remaining";

export interface RenderOptions {
    focusMode?: boolean;
    /** How templates are drawn in focus mode (outside it: always "half"). */
    templateDisplayMode?: TemplateDisplayMode;
    focusDimMode?: FocusDimMode;
    focusHighlight?: FocusHighlight;
    keepCanvasVisibleDuringRefresh?: boolean;
}

export interface TemplateProgress {
    correct: number;
    total: number;
}

export interface BoardProgress {
    boardPixels: number;
    /** Board pixels covered by a template. */
    templatePixels: number;
    /** Covered pixels that match their template; unknown until the board can be read. */
    correctPixels?: number;
    templates: Map<Template, TemplateProgress>;
}

export interface RendererCallbacks {
    /** The user clicked a template pixel (or away from all templates). */
    onTemplateSelected?: (template: Template | undefined) => void;
    /** Sent whenever template coverage or progress changes. */
    onProgress?: (progress: BoardProgress) => void;
}

/** A template image (current frame) ready to draw. */
export interface RenderedTemplate {
    template: Template;
    sourceUrl: string;
    pixels: ImageData;
}

export interface Size {
    width: number;
    height: number;
}
