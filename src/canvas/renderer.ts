import type { Template } from "../templates/types";
import {
    getEarliestFrameChange,
    getFrameIndex,
    getFrameWidth,
} from "../templates/animation";
import { getTemplatePixels } from "../pixels/templatePixels";
import { Timer } from "../lib/timers";
import { isPlaceholderBoardSize } from "../site/dom";
import { findPaletteInput } from "../site/palette";
import {
    buildPixelOwnership,
    countOwnedPixels,
    paintOverlay,
    templatePixelAt,
    type PaintOptions,
} from "./draw";
import { PaletteHighlight } from "./paletteHighlight";
import { RefreshSnapshot } from "./refreshSnapshot";
import { TemplateOutline } from "./templateOutline";
import { onClickWithoutDrag } from "./clickWithoutDrag";
import type {
    RenderedTemplate,
    RendererCallbacks,
    RenderOptions,
    Size,
} from "./types";

/**
 * Each board pixel is drawn as an OVERLAY_SCALE x OVERLAY_SCALE block on the
 * overlay canvas, so that "half" mode can draw a smaller square in the middle.
 */
const OVERLAY_SCALE = 9;

/**
 * Draws templates on a canvas stacked over the site's board canvas, and
 * handles clicks on template pixels.
 *
 * DOM layout it expects (the site's):
 *
 *     boardParent            <- overlay + snapshot canvases are added here
 *       wrapper              <- hidden while the board is loading
 *         canvas (source)    <- 16x9 placeholder size until the board loads
 *       img                  <- PNG of the board, shown only while loading
 */
export class TemplateRenderer {
    private overlay: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;
    private boardParent: HTMLElement;
    private previousBoardParentPosition: string | undefined;

    private snapshot: RefreshSnapshot;
    private outline: TemplateOutline;
    private highlight = new PaletteHighlight();
    private observer: MutationObserver;
    private removeClickListeners: () => void;

    private board: Size = { width: 0, height: 0 };

    private templates: Template[] = [];
    private renderedTemplates: RenderedTemplate[] = [];
    private selectedTemplate?: Template;
    private options: RenderOptions = {};

    /** Increments on every render, so stale async renders can bail out. */
    private renderVersion = 0;
    private animationTimer = new Timer();

    constructor(
        private source: HTMLCanvasElement,
        private callbacks: RendererCallbacks = {},
    ) {
        const wrapper = source.parentElement;
        const boardParent = wrapper?.parentElement;

        if (!wrapper || !boardParent) {
            throw new Error("Canvas or its grandparent element is missing");
        }

        this.boardParent = boardParent;
        this.makeBoardParentPositioned();

        this.snapshot = new RefreshSnapshot(boardParent, source);

        this.overlay = createOverlayCanvas();
        const context = this.overlay.getContext("2d");

        if (!context) {
            this.snapshot.destroy();
            this.highlight.destroy();
            throw new Error("Could not create overlay canvas context");
        }

        this.context = context;
        boardParent.appendChild(this.overlay);
        this.outline = new TemplateOutline(boardParent, () => this.board);

        this.observer = new MutationObserver(this.handleMutations);
        this.observer.observe(source, {
            attributes: true,
            attributeFilter: ["width", "height", "class", "style"],
        });
        this.observer.observe(wrapper, {
            attributes: true,
            attributeFilter: ["class"],
        });
        this.observer.observe(boardParent, { childList: true });

        const boardImage = this.getBoardImage();
        if (boardImage) this.watchBoardImage(boardImage);

        this.removeClickListeners = onClickWithoutDrag(source, {
            onClick: this.handleClick,
            onDragStart: () => {
                this.highlight.clear();
                this.setSelectedTemplate(undefined);
            },
        });

        this.syncDimensions();
        this.syncSnapshot();
    }

    // -------------------------------------------------------------------------
    // Public API
    // -------------------------------------------------------------------------

    setTemplates(templates: Template[]): void {
        this.templates = templates;

        if (
            this.selectedTemplate &&
            !templates.includes(this.selectedTemplate)
        ) {
            this.setSelectedTemplate(undefined);
        }

        void this.render();
    }

    setOptions(options: RenderOptions): void {
        const before = paintOptions(this.options);
        this.options = { ...this.options, ...options };
        const after = paintOptions(this.options);

        this.syncSnapshot();

        if (
            before.focusMode !== after.focusMode ||
            before.displayMode !== after.displayMode ||
            (after.focusMode && before.dimMode !== after.dimMode)
        ) {
            void this.render();
        }
    }

    /** Outlines a template on the board, or removes the outline. */
    outlineTemplate(template: Template | undefined): void {
        void this.outline.show(template);
    }

    destroy(): void {
        this.renderVersion++;
        this.animationTimer.clear();
        this.observer.disconnect();
        this.removeClickListeners();

        this.highlight.destroy();
        this.snapshot.destroy();
        this.outline.destroy();
        this.overlay.remove();

        if (this.previousBoardParentPosition !== undefined) {
            this.boardParent.style.position = this.previousBoardParentPosition;
        }

        this.setSelectedTemplate(undefined);
        this.renderedTemplates = [];
    }

    // -------------------------------------------------------------------------
    // Rendering
    // -------------------------------------------------------------------------

    private async render(): Promise<void> {
        this.animationTimer.clear();

        const version = ++this.renderVersion;
        const loaded = await this.loadTemplates(Date.now() / 1000);

        if (version !== this.renderVersion) return;

        this.syncDimensions();

        const board = this.board;
        if (board.width <= 0 || board.height <= 0) return;

        this.renderedTemplates = loaded;

        const owners = buildPixelOwnership(loaded, board);

        this.callbacks.onCoverage?.({
            coveredPixels: countOwnedPixels(owners),
            totalPixels: board.width * board.height,
        });

        paintOverlay(
            this.context,
            board,
            loaded,
            owners,
            paintOptions(this.options),
        );

        this.scheduleNextFrame();
    }

    /** Loads the current frame of every template image; skips failures. */
    private async loadTemplates(
        nowSeconds: number,
    ): Promise<RenderedTemplate[]> {
        const jobs = this.templates.flatMap((template) =>
            template.sources.map(async (url) => {
                const frameIndex = getFrameIndex(template, nowSeconds);

                try {
                    const pixels = await getTemplatePixels(
                        url,
                        frameIndex,
                        getFrameWidth(template),
                    );

                    if (pixels) return { template, sourceUrl: url, pixels };

                    console.error(
                        "[Ludwig] Animation frame is outside the source image:",
                        template.name,
                        url,
                        frameIndex,
                    );
                } catch (error) {
                    console.error(
                        "[Ludwig] Failed to load template image:",
                        template.name,
                        url,
                        error,
                    );
                }

                return null;
            }),
        );

        const loaded = await Promise.all(jobs);
        return loaded.filter((item) => item !== null);
    }

    /** Re-renders when the next animated template changes frame. */
    private scheduleNextFrame(): void {
        const next = getEarliestFrameChange(this.templates, Date.now() / 1000);

        if (next === undefined) {
            this.animationTimer.clear();
        } else {
            this.animationTimer.at(next, () => void this.render(), 5);
        }
    }

    // -------------------------------------------------------------------------
    // Clicks and palette highlighting
    // -------------------------------------------------------------------------

    private handleClick = (event: MouseEvent): void => {
        const rect = this.source.getBoundingClientRect();
        const { width, height } = this.source;

        const pixelX = Math.floor(
            ((event.clientX - rect.left) / rect.width) * width,
        );
        const pixelY = Math.floor(
            ((event.clientY - rect.top) / rect.height) * height,
        );

        if (
            rect.width <= 0 ||
            rect.height <= 0 ||
            pixelX < 0 ||
            pixelY < 0 ||
            pixelX >= width ||
            pixelY >= height
        ) {
            this.highlight.clear();
            return;
        }

        const hit = templatePixelAt(this.renderedTemplates, pixelX, pixelY);

        this.setSelectedTemplate(hit?.item.template);

        const input = hit && findPaletteInput(...hit.rgb);

        if (input) {
            this.highlight.show(input);
        } else {
            this.highlight.clear();
        }
    };

    private setSelectedTemplate(template: Template | undefined): void {
        if (this.selectedTemplate === template) return;

        this.selectedTemplate = template;
        this.callbacks.onTemplateSelected?.(template);
    }

    // -------------------------------------------------------------------------
    // Following the board: size changes, reloads and the refresh snapshot
    // -------------------------------------------------------------------------

    private handleMutations = (records: MutationRecord[]): void => {
        for (const record of records) {
            if (
                record.target === this.source.parentElement &&
                record.attributeName === "class"
            ) {
                this.syncSnapshot();
            }

            for (const node of record.addedNodes) {
                if (node instanceof HTMLImageElement) this.watchBoardImage(node);
            }
        }

        if (this.syncDimensions()) void this.render();
    };

    private getBoardImage(): HTMLImageElement | undefined {
        for (const child of this.boardParent.children) {
            if (child instanceof HTMLImageElement) return child;
        }

        return undefined;
    }

    /** The board image can give us the board size before the canvas does. */
    private watchBoardImage(image: HTMLImageElement): void {
        image.addEventListener("load", this.handleBoardImageLoad, {
            once: true,
        });
    }

    private handleBoardImageLoad = (): void => {
        if (this.syncDimensions()) void this.render();
    };

    /**
     * The board size, in board pixels. While the canvas still has its
     * placeholder size, this is the size of the board image on first load,
     * and unknown afterwards (reloads keep the last known size).
     */
    private readBoardSize(): Size | undefined {
        const { width, height } = this.source;

        if (!isPlaceholderBoardSize(width, height)) return { width, height };
        if (this.board.width > 0) return undefined;

        const image = this.getBoardImage();
        if (!image || image.naturalWidth <= 0) return undefined;

        return { width: image.naturalWidth, height: image.naturalHeight };
    }

    /** Matches the overlay size to the board. Returns true if it changed. */
    private syncDimensions(): boolean {
        const size = this.readBoardSize();
        if (!size) return false;

        const { width, height } = size;
        const overlayWidth = width * OVERLAY_SCALE;
        const overlayHeight = height * OVERLAY_SCALE;

        if (
            width === this.board.width &&
            height === this.board.height &&
            this.overlay.width === overlayWidth &&
            this.overlay.height === overlayHeight
        ) {
            return false;
        }

        this.board = { width, height };
        this.resizeOverlay(overlayWidth, overlayHeight);

        return true;
    }

    /**
     * Resizing a canvas clears it; keep the old frame visible (stretched)
     * until the next render replaces it.
     */
    private resizeOverlay(width: number, height: number): void {
        if (this.overlay.width === width && this.overlay.height === height) {
            return;
        }

        const previous = document.createElement("canvas");
        previous.width = this.overlay.width;
        previous.height = this.overlay.height;

        const previousContext = previous.getContext("2d");
        const keepPrevious =
            previousContext !== null && previous.width > 0 && previous.height > 0;

        if (keepPrevious) previousContext.drawImage(this.overlay, 0, 0);

        this.overlay.width = width;
        this.overlay.height = height;
        this.context.imageSmoothingEnabled = false;

        if (keepPrevious) this.context.drawImage(previous, 0, 0, width, height);
    }

    private syncSnapshot(): void {
        this.snapshot.sync(this.options.keepCanvasVisibleDuringRefresh === true);
    }

    /** The overlay is absolutely positioned, so its parent must be too. */
    private makeBoardParentPositioned(): void {
        const style = getComputedStyle(this.boardParent);

        if (style.position === "static" && style.transform === "none") {
            this.previousBoardParentPosition = this.boardParent.style.position;
            this.boardParent.style.position = "relative";
        }
    }
}

/**
 * The effective paint settings: the template display mode only applies in
 * focus mode (the panel disables it otherwise); outside it, always "half".
 */
function paintOptions(options: RenderOptions): PaintOptions {
    const focusMode = options.focusMode === true;

    return {
        focusMode,
        displayMode: focusMode ? (options.templateDisplayMode ?? "half") : "half",
        dimMode: options.focusDimMode ?? "partial",
    };
}

function createOverlayCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.className = "ludwig-template-overlay";

    Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center",
        pointerEvents: "none",
        imageRendering: "pixelated",
        zIndex: "2147483646",
    });

    return canvas;
}
