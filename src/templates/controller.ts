import type { Template } from "./types";
import type { RenderOptions } from "./renderer";
import { TemplateRenderer } from "./renderer";

export class CanvasOverlayController {
    private renderer?: TemplateRenderer;
    private canvas?: HTMLCanvasElement;

    private templates: Template[] = [];
    private options: Partial<RenderOptions> = {};

    private observer: MutationObserver;

    constructor(
        private selector: string,
        private onTemplateSelected?: (template: Template | undefined) => void,
    ) {
        this.observer = new MutationObserver(() => {
            this.syncCanvas();
        });

        this.observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
        });

        this.syncCanvas();
    }

    private syncCanvas() {
        const canvas = document.querySelector<HTMLCanvasElement>(this.selector);

        if (canvas === this.canvas) return;

        this.renderer?.destroy();
        this.renderer = undefined;
        this.canvas = canvas ?? undefined;

        if (!canvas) return;

        this.renderer = new TemplateRenderer(canvas, this.onTemplateSelected);

        this.renderer.setTemplates(this.templates);
        this.renderer.setOptions(this.options);
    }

    setTemplates(templates: Template[]) {
        this.templates = templates;
        this.renderer?.setTemplates(templates);
    }

    setOptions(options: Partial<RenderOptions>) {
        this.options = {
            ...this.options,
            ...options,
        };

        this.renderer?.setOptions(this.options);
    }

    destroy() {
        this.observer.disconnect();
        this.renderer?.destroy();
        this.renderer = undefined;
        this.canvas = undefined;
    }
}
