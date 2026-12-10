import type { Template } from "../templates/types";
import { TemplateRenderer } from "./renderer";
import type { RendererCallbacks, RenderOptions } from "./types";

/**
 * Keeps a TemplateRenderer attached to the site's board canvas, recreating
 * it whenever the site replaces the canvas element, and remembers the
 * templates and options to hand to each new renderer.
 */
export class CanvasOverlayController {
    private renderer?: TemplateRenderer;
    private canvas?: HTMLCanvasElement;

    private templates: Template[] = [];
    private options: RenderOptions = {};
    private outlined?: { template: Template | undefined; dim: boolean };

    private observer = new MutationObserver(() => this.syncCanvas());

    constructor(
        private selector: string,
        private callbacks: RendererCallbacks = {},
    ) {
        this.observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
        });

        this.syncCanvas();
    }

    setTemplates(templates: Template[]): void {
        this.templates = templates;
        this.renderer?.setTemplates(templates);
    }

    setOptions(options: RenderOptions): void {
        this.options = { ...this.options, ...options };
        this.renderer?.setOptions(this.options);
    }

    /**
     * Outlines a template on the board (undefined removes the outline),
     * dimming the rest of the board if `dim`.
     */
    outlineTemplate(template: Template | undefined, dim: boolean): void {
        this.outlined = { template, dim };
        this.renderer?.outlineTemplate(template, dim);
    }

    /** Pans and zooms the site's view to a template. */
    navigateTo(template: Template, obscuredRight: number): void {
        void this.renderer?.navigateTo(template, obscuredRight);
    }

    destroy(): void {
        this.observer.disconnect();
        this.renderer?.destroy();
        this.renderer = undefined;
        this.canvas = undefined;
    }

    private syncCanvas(): void {
        const canvas =
            document.querySelector<HTMLCanvasElement>(this.selector) ??
            undefined;

        if (canvas === this.canvas) return;

        this.renderer?.destroy();
        this.renderer = undefined;
        this.canvas = canvas;

        if (!canvas) return;

        this.renderer = new TemplateRenderer(canvas, this.callbacks);
        this.renderer.setTemplates(this.templates);
        this.renderer.setOptions(this.options);
        if (this.outlined) {
            this.renderer.outlineTemplate(
                this.outlined.template,
                this.outlined.dim,
            );
        }
    }
}
