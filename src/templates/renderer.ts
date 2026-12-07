import type { Template } from "./types";
import { fetchImageBlobUrl } from "./request";

export type RenderMode = "color" | "index";

export interface RenderOptions {
    mode: RenderMode;
    focusMode?: boolean;
    templateDisplayMode?: "off" | "half" | "full";
    focusDimMode?: "partial" | "full";
}

interface RenderedTemplate {
    template: Template;
    sourceUrl: string;
    pixels: ImageData;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
    let cached = imageCache.get(url);

    if (!cached) {
        cached = (async () => {
            const blobUrl = await fetchImageBlobUrl(url);

            try {
                const image = new Image();

                await new Promise<void>((resolve, reject) => {
                    image.onload = () => resolve();
                    image.onerror = () =>
                        reject(
                            new Error(`Failed to load template image: ${url}`),
                        );

                    image.src = blobUrl;
                });

                return image;
            } finally {
                URL.revokeObjectURL(blobUrl);
            }
        })();

        imageCache.set(url, cached);

        // Allow failed requests to be retried.
        cached.catch(() => {
            if (imageCache.get(url) === cached) {
                imageCache.delete(url);
            }
        });
    }

    return cached;
}

function parseRgb(value: string): [number, number, number] | null {
    const match = value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);

    if (!match) return null;

    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function rgbKey(r: number, g: number, b: number): string {
    return `${r},${g},${b}`;
}

function getTemplateFrameIndex(template: Template, now: number): number {
    const frameCount = template.frameCount;
    const frameWidth = template.frameWidth;
    const secondsPerFrame = template.secondsPerFrame;
    const startTimestamp = template.startTimestamp;

    if (
        !Number.isInteger(frameCount) ||
        frameCount === undefined ||
        frameCount <= 1 ||
        typeof frameWidth !== "number" ||
        !Number.isFinite(frameWidth) ||
        frameWidth <= 0 ||
        typeof secondsPerFrame !== "number" ||
        !Number.isFinite(secondsPerFrame) ||
        secondsPerFrame <= 0 ||
        typeof startTimestamp !== "number" ||
        !Number.isFinite(startTimestamp)
    ) {
        return 0;
    }

    if (now < startTimestamp) return 0;

    // Animation stops on the final frame; it never wraps back to frame zero.
    const elapsedFrames = Math.floor((now - startTimestamp) / secondsPerFrame);

    return Math.min(frameCount - 1, Math.max(0, elapsedFrames));
}

export class TemplateRenderer {
    private overlay: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;

    private resizeObserver: ResizeObserver;
    private attributeObserver: MutationObserver;

    private templates: Template[] = [];
    private renderedTemplates: RenderedTemplate[] = [];

    // Track the source canvas's intrinsic dimensions separately from the
    // overlay's display dimensions. The board can change its pixel dimensions
    // without changing its CSS size.
    private sourceWidth = 0;
    private sourceHeight = 0;

    private renderVersion = 0;
    private animationTimer?: number;

    private highlightedInput?: HTMLInputElement;
    private highlight: HTMLDivElement;

    private pointerStart?: { x: number; y: number };
    private pointerDragged = false;
    private selectedTemplate?: Template;
    private options: Partial<RenderOptions> = {};

    constructor(
        private source: HTMLCanvasElement,
        private onTemplateSelected?: (template: Template | undefined) => void,
    ) {
        const parent = source.parentElement;

        if (!parent) {
            throw new Error("Canvas has no parent element");
        }

        this.overlay = document.createElement("canvas");
        this.overlay.className = "ludwig-template-overlay";

        Object.assign(this.overlay.style, {
            position: "absolute",
            inset: "0",
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            imageRendering: "pixelated",
            zIndex: "9999",
        });

        const context = this.overlay.getContext("2d");

        if (!context) {
            throw new Error("Could not create overlay canvas context");
        }

        this.context = context;
        parent.appendChild(this.overlay);

        this.highlight = document.createElement("div");

        Object.assign(this.highlight.style, {
            position: "fixed",
            display: "none",
            pointerEvents: "none",
            boxSizing: "border-box",
            border: "2px solid white",
            borderRadius: "50%",
            background:
                "radial-gradient(circle, white 0 2px, transparent 2.5px)",
            boxShadow: "0 0 0 1px black",
            zIndex: "2147483647",
        });

        document.body.appendChild(this.highlight);

        this.resizeObserver = new ResizeObserver(() => {
            if (this.syncDimensions()) {
                void this.render();
            }

            this.syncHighlightPosition();
        });

        this.resizeObserver.observe(source);

        this.attributeObserver = new MutationObserver(() => {
            if (this.syncDimensions()) {
                void this.render();
            }
        });

        this.attributeObserver.observe(source, {
            attributes: true,
            attributeFilter: ["width", "height"],
        });

        this.source.addEventListener("click", this.handleCanvasClick);

        this.source.addEventListener("pointerdown", this.handlePointerDown);
        window.addEventListener("pointermove", this.handlePointerMove);
        window.addEventListener("pointerup", this.handlePointerUp);
        window.addEventListener("pointercancel", this.handlePointerUp);

        window.addEventListener("scroll", this.syncHighlightPosition, true);
        window.addEventListener("resize", this.syncHighlightPosition);

        this.syncDimensions();
    }

    private syncDimensions(): boolean {
        // Keep the overlay bitmap in the source canvas's intrinsic pixel
        // coordinate system. Using devicePixelRatio here introduces a second
        // scaling step, which can make the dimming mask drift from the board's
        // actual pixel grid when the canvas is displayed at a fractional scale.
        const width = Math.max(1, this.source.width);
        const height = Math.max(1, this.source.height);

        const sourceDimensionsChanged =
            this.source.width !== this.sourceWidth ||
            this.source.height !== this.sourceHeight;

        const overlayDimensionsChanged =
            this.overlay.width !== width || this.overlay.height !== height;

        if (!sourceDimensionsChanged && !overlayDimensionsChanged) {
            return false;
        }

        this.sourceWidth = this.source.width;
        this.sourceHeight = this.source.height;

        if (overlayDimensionsChanged) {
            this.overlay.width = width;
            this.overlay.height = height;

            // Resizing a canvas resets its context state.
            this.context.imageSmoothingEnabled = false;
        }

        // A source-canvas pixel-size change requires a redraw even when its
        // CSS/display size (and therefore the overlay size) stays the same.
        return true;
    }

    setTemplates(templates: Template[]) {
        console.log("[Ludwig] Renderer received templates:", templates.length);

        this.templates = templates;

        if (
            this.selectedTemplate &&
            !templates.includes(this.selectedTemplate)
        ) {
            this.setSelectedTemplate(undefined);
        }

        void this.render();
    }

    setOptions(options: Partial<RenderOptions>) {
        const previousFocusMode = this.options.focusMode === true;
        const previousTemplateDisplayMode =
            this.options.templateDisplayMode ?? "half";
        const previousFocusDimMode = this.options.focusDimMode ?? "partial";

        this.options = {
            ...this.options,
            ...options,
        };

        const focusMode = this.options.focusMode === true;
        // Outside focus mode, templates always use their normal 50% rendering.
        // The stored visibility choice only takes effect while focus mode is on.
        const templateDisplayMode = focusMode
            ? this.options.templateDisplayMode ?? "off"
            : "half";
        const focusDimMode = this.options.focusDimMode ?? "partial";

        if (
            previousFocusMode !== focusMode ||
            previousTemplateDisplayMode !== templateDisplayMode ||
            (focusMode && previousFocusDimMode !== focusDimMode)
        ) {
            void this.render();
        }
    }

    /**
     * Returns the canvas coordinates of the first non-transparent pixel
     * in the template's first source image.
     */
    async getFirstOpaquePixel(
        template: Template,
    ): Promise<{ x: number; y: number } | undefined> {
        const sourceUrl = template.sources[0];

        if (!sourceUrl) return undefined;

        let rendered = this.renderedTemplates.find(
            (item) =>
                item.template === template && item.sourceUrl === sourceUrl,
        );

        // The image may not have finished loading when the user clicks.
        if (!rendered) {
            await this.render();

            rendered = this.renderedTemplates.find(
                (item) =>
                    item.template === template && item.sourceUrl === sourceUrl,
            );
        }

        if (!rendered) return undefined;

        const { pixels } = rendered;

        // Scan from top to bottom, then left to right.
        for (let y = 0; y < pixels.height; y++) {
            for (let x = 0; x < pixels.width; x++) {
                const alphaIndex = (y * pixels.width + x) * 4 + 3;

                if (pixels.data[alphaIndex] > 0) {
                    return {
                        x: template.x + x + 0.5,
                        y: template.y + y + 0.5,
                    };
                }
            }
        }

        return undefined;
    }

    private getPaletteInput(
        r: number,
        g: number,
        b: number,
    ): HTMLInputElement | undefined {
        const key = rgbKey(r, g, b);

        const inputs = document.querySelectorAll<HTMLInputElement>(
            'input[type="radio"][name="color"]',
        );

        for (const input of inputs) {
            const ariaRgb = input.getAttribute("aria-label") ?? "";
            const styleRgb = getComputedStyle(input).backgroundColor;

            const rgb = parseRgb(ariaRgb) ?? parseRgb(styleRgb);

            if (!rgb) continue;

            if (rgbKey(...rgb) === key) {
                return input;
            }
        }

        return undefined;
    }

    private handlePointerDown = (event: PointerEvent) => {
        this.pointerStart = {
            x: event.clientX,
            y: event.clientY,
        };

        this.pointerDragged = false;
    };

    private handlePointerMove = (event: PointerEvent) => {
        if (!this.pointerStart || this.pointerDragged) return;

        const dx = event.clientX - this.pointerStart.x;
        const dy = event.clientY - this.pointerStart.y;

        // Movement greater than 3 screen pixels counts as a drag.
        if (dx * dx + dy * dy > 9) {
            this.pointerDragged = true;
            this.clearHighlight();
            this.setSelectedTemplate(undefined);
        }
    };

    private handlePointerUp = () => {
        this.pointerStart = undefined;
    };

    private handleCanvasClick = (event: MouseEvent) => {
        if (this.pointerDragged) {
            this.pointerDragged = false;
            this.clearHighlight();
            return;
        }

        const rect = this.source.getBoundingClientRect();

        if (
            rect.width <= 0 ||
            rect.height <= 0 ||
            this.source.width <= 0 ||
            this.source.height <= 0
        ) {
            this.clearHighlight();
            return;
        }

        // Convert screen coordinates into source-canvas pixel coordinates.
        const pixelX = Math.floor(
            ((event.clientX - rect.left) / rect.width) * this.source.width,
        );

        const pixelY = Math.floor(
            ((event.clientY - rect.top) / rect.height) * this.source.height,
        );

        if (
            pixelX < 0 ||
            pixelY < 0 ||
            pixelX >= this.source.width ||
            pixelY >= this.source.height
        ) {
            this.clearHighlight();
            return;
        }

        const rendered = this.getRenderedTemplateAtPixel(pixelX, pixelY);

        if (!rendered) {
            this.clearHighlight();
            this.setSelectedTemplate(undefined);
            return;
        }

        this.setSelectedTemplate(rendered.template);

        const { pixels } = rendered;
        const localX = pixelX - rendered.template.x;
        const localY = pixelY - rendered.template.y;
        const pixelIndex = (localY * pixels.width + localX) * 4;
        const color: [number, number, number] = [
            pixels.data[pixelIndex],
            pixels.data[pixelIndex + 1],
            pixels.data[pixelIndex + 2],
        ];

        const input = this.getPaletteInput(...color);

        if (!input) {
            this.clearHighlight();
            return;
        }

        this.highlightInput(input);
    };

    private getRenderedTemplateAtPixel(
        pixelX: number,
        pixelY: number,
    ): RenderedTemplate | undefined {
        // Match drawing order: the first non-transparent template wins.
        for (const item of this.renderedTemplates) {
            const localX = pixelX - item.template.x;
            const localY = pixelY - item.template.y;

            if (
                localX < 0 ||
                localY < 0 ||
                localX >= item.pixels.width ||
                localY >= item.pixels.height
            ) {
                continue;
            }

            const index = (localY * item.pixels.width + localX) * 4;

            if (item.pixels.data[index + 3] === 0) continue;

            return item;
        }

        return undefined;
    }

    private setSelectedTemplate(template: Template | undefined) {
        if (this.selectedTemplate === template) return;

        this.selectedTemplate = template;
        this.onTemplateSelected?.(template);
    }

    private highlightInput(input: HTMLInputElement) {
        this.highlightedInput = input;
        this.syncHighlightPosition();
    }

    private syncHighlightPosition = () => {
        const input = this.highlightedInput;

        if (!input || !input.isConnected) {
            this.clearHighlight();
            return;
        }

        const rect = input.getBoundingClientRect();

        if (rect.width <= 0 || rect.height <= 0) {
            this.highlight.style.display = "none";
            return;
        }

        const size = Math.max(
            6,
            Math.min(14, rect.width * 0.65, rect.height * 0.65),
        );

        Object.assign(this.highlight.style, {
            display: "block",
            width: `${size}px`,
            height: `${size}px`,
            left: `${rect.left + (rect.width - size) / 2}px`,
            top: `${rect.top + (rect.height - size) / 2}px`,
        });
    };

    private clearHighlight() {
        this.highlightedInput = undefined;
        this.highlight.style.display = "none";
    }

    private clearAnimationTimer() {
        if (this.animationTimer !== undefined) {
            window.clearTimeout(this.animationTimer);
            this.animationTimer = undefined;
        }
    }

    private scheduleAnimationRender() {
        this.clearAnimationTimer();

        const now = Date.now() / 1000;
        let nextFrameTimestamp = Number.POSITIVE_INFINITY;

        for (const template of this.templates) {
            const frameCount = template.frameCount;
            const secondsPerFrame = template.secondsPerFrame;
            const startTimestamp = template.startTimestamp;

            if (
                !Number.isInteger(frameCount) ||
                frameCount === undefined ||
                frameCount <= 1 ||
                typeof template.frameWidth !== "number" ||
                !Number.isFinite(template.frameWidth) ||
                template.frameWidth <= 0 ||
                typeof secondsPerFrame !== "number" ||
                !Number.isFinite(secondsPerFrame) ||
                secondsPerFrame <= 0 ||
                typeof startTimestamp !== "number" ||
                !Number.isFinite(startTimestamp)
            ) {
                continue;
            }

            const currentFrame = getTemplateFrameIndex(template, now);

            // There is no further boundary once the final frame is reached.
            if (currentFrame >= frameCount - 1) continue;

            const nextBoundary =
                now < startTimestamp
                    ? startTimestamp
                    : startTimestamp + (currentFrame + 1) * secondsPerFrame;

            nextFrameTimestamp = Math.min(nextFrameTimestamp, nextBoundary);
        }

        if (!Number.isFinite(nextFrameTimestamp)) return;

        const delay = Math.max(0, (nextFrameTimestamp - now) * 1000);

        // A small margin avoids firing just before the timestamp boundary.
        this.animationTimer = window.setTimeout(() => {
            this.animationTimer = undefined;
            void this.render();
        }, delay + 5);
    }

    async render() {
        this.clearAnimationTimer();

        const version = ++this.renderVersion;

        // Use one timestamp for every source so layers cannot land on
        // different animation frames if a frame boundary passes mid-render.
        const renderTimestamp = Date.now() / 1000;

        // Every image belonging to a template is rendered at that template's
        // coordinates. Keeping each image as its own rendered entry also makes
        // palette lookup follow the same topmost-image ordering as drawing.
        const imageJobs = this.templates.flatMap((template) =>
            template.sources.map(async (url) => {
                try {
                    const image = await loadImage(url);

                    const frameIndex = getTemplateFrameIndex(
                        template,
                        renderTimestamp,
                    );
                    const frameWidth =
                        template.frameCount !== undefined &&
                        template.frameCount > 1 &&
                        typeof template.frameWidth === "number" &&
                        Number.isFinite(template.frameWidth) &&
                        template.frameWidth > 0
                            ? template.frameWidth
                            : image.naturalWidth;
                    const sourceX = frameIndex * frameWidth;
                    const cropWidth = Math.min(
                        frameWidth,
                        image.naturalWidth - sourceX,
                    );

                    if (cropWidth <= 0) {
                        console.error(
                            "[Ludwig] Animation frame is outside the source image:",
                            template.name,
                            url,
                            frameIndex,
                        );
                        return null;
                    }

                    const temp = document.createElement("canvas");
                    temp.width = cropWidth;
                    temp.height = image.naturalHeight;

                    const tempContext = temp.getContext("2d");

                    if (!tempContext) return null;

                    tempContext.drawImage(
                        image,
                        sourceX,
                        0,
                        cropWidth,
                        image.naturalHeight,
                        0,
                        0,
                        cropWidth,
                        image.naturalHeight,
                    );

                    const pixels = tempContext.getImageData(
                        0,
                        0,
                        temp.width,
                        temp.height,
                    );

                    return { template, sourceUrl: url, pixels };
                } catch (error) {
                    console.error(
                        "[Ludwig] Failed to load template image:",
                        template.name,
                        url,
                        error,
                    );

                    return null;
                }
            }),
        );

        const loaded = await Promise.all(imageJobs);

        if (version !== this.renderVersion) return;

        this.syncDimensions();

        this.renderedTemplates = loaded.filter(
            (item): item is RenderedTemplate => item !== null,
        );

        const ctx = this.context;

        const scaleX = this.overlay.width / this.source.width;
        const scaleY = this.overlay.height / this.source.height;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);

        const focusMode = this.options.focusMode === true;
        const templateDisplayMode = this.options.templateDisplayMode ?? "half";
        const focusDimMode = this.options.focusDimMode ?? "partial";

        // Build the focus mask independently from template visibility. The
        // template footprint is always revealed through the mask, even when
        // template artwork is set to Off.
        if (focusMode) {
            ctx.fillStyle = focusDimMode === "full"
                ? "rgba(0, 0, 0, 1)"
                : "rgba(0, 0, 0, 0.55)";
            ctx.fillRect(0, 0, this.overlay.width, this.overlay.height);
        }

        // Resolve pixel ownership first so overlapping templates have the
        // same priority for both the focus cutout and the rendered artwork.
        const occupied = new Uint8Array(this.source.width * this.source.height);
        let coveredPixels = 0;

        for (const item of this.renderedTemplates) {
            const { template, pixels } = item;
            const data = pixels.data;

            for (let y = 0; y < pixels.height; y++) {
                for (let x = 0; x < pixels.width; x++) {
                    const index = (y * pixels.width + x) * 4;
                    if (data[index + 3] === 0) continue;

                    const pixelX = template.x + x;
                    const pixelY = template.y + y;

                    if (
                        pixelX < 0 || pixelY < 0 ||
                        pixelX >= this.source.width ||
                        pixelY >= this.source.height
                    ) continue;

                    const occupiedIndex = pixelY * this.source.width + pixelX;
                    if (occupied[occupiedIndex]) continue;
                    occupied[occupiedIndex] = 1;
                    coveredPixels++;
                }
            }
        }

        window.dispatchEvent(
            new CustomEvent("ludwig-template-coverage", {
                detail: {
                    coveredPixels,
                    totalPixels: this.source.width * this.source.height,
                },
            }),
        );

        // Cut the complete template footprint out of the dimming layer.
        if (focusMode) {
            for (let pixelY = 0; pixelY < this.source.height; pixelY++) {
                for (let pixelX = 0; pixelX < this.source.width; pixelX++) {
                    if (!occupied[pixelY * this.source.width + pixelX]) continue;

                    const left = Math.round(pixelX * scaleX);
                    const top = Math.round(pixelY * scaleY);
                    const right = Math.round((pixelX + 1) * scaleX);
                    const bottom = Math.round((pixelY + 1) * scaleY);
                    ctx.clearRect(left, top, Math.max(1, right - left), Math.max(1, bottom - top));
                }
            }
        }

        // Render template artwork according to its independent visibility mode.
        if (templateDisplayMode !== "off") {
            for (const item of this.renderedTemplates) {
                const { template, pixels } = item;
                const data = pixels.data;

                for (let y = 0; y < pixels.height; y++) {
                    for (let x = 0; x < pixels.width; x++) {
                        const index = (y * pixels.width + x) * 4;
                        const alpha = data[index + 3];
                        if (alpha === 0) continue;

                        const pixelX = template.x + x;
                        const pixelY = template.y + y;
                        if (
                            pixelX < 0 || pixelY < 0 ||
                            pixelX >= this.source.width ||
                            pixelY >= this.source.height
                        ) continue;

                        // Only the first template claiming a canvas pixel is drawn.
                        let claimedByEarlierTemplate = false;
                        for (const earlier of this.renderedTemplates) {
                            if (earlier === item) break;
                            const localX = pixelX - earlier.template.x;
                            const localY = pixelY - earlier.template.y;
                            if (
                                localX >= 0 && localY >= 0 &&
                                localX < earlier.pixels.width &&
                                localY < earlier.pixels.height &&
                                earlier.pixels.data[(localY * earlier.pixels.width + localX) * 4 + 3] > 0
                            ) {
                                claimedByEarlierTemplate = true;
                                break;
                            }
                        }
                        if (claimedByEarlierTemplate) continue;

                        const centerX = (pixelX + 0.5) * scaleX;
                        const centerY = (pixelY + 0.5) * scaleY;
                        let left: number;
                        let top: number;
                        let width: number;
                        let height: number;

                        if (templateDisplayMode === "full") {
                            left = Math.round(pixelX * scaleX);
                            top = Math.round(pixelY * scaleY);
                            width = Math.max(1, Math.round((pixelX + 1) * scaleX) - left);
                            height = Math.max(1, Math.round((pixelY + 1) * scaleY) - top);
                        } else {
                            const size = Math.max(1, Math.round(Math.min(scaleX, scaleY) * 0.5));
                            left = Math.round(centerX - size / 2);
                            top = Math.round(centerY - size / 2);
                            width = size;
                            height = size;
                        }

                        ctx.fillStyle = `rgba(${data[index]}, ${data[index + 1]}, ${data[index + 2]}, ${alpha / 255})`;
                        ctx.fillRect(left, top, width, height);
                    }
                }
            }
        }

        this.scheduleAnimationRender();
    }

    destroy() {
        this.renderVersion++;
        this.clearAnimationTimer();

        this.resizeObserver.disconnect();
        this.attributeObserver.disconnect();

        this.source.removeEventListener("click", this.handleCanvasClick);

        this.source.removeEventListener("pointerdown", this.handlePointerDown);
        window.removeEventListener("pointermove", this.handlePointerMove);
        window.removeEventListener("pointerup", this.handlePointerUp);
        window.removeEventListener("pointercancel", this.handlePointerUp);

        window.removeEventListener("scroll", this.syncHighlightPosition, true);
        window.removeEventListener("resize", this.syncHighlightPosition);

        this.highlight.remove();
        this.overlay.remove();
        this.setSelectedTemplate(undefined);

        this.renderedTemplates = [];
    }
}
