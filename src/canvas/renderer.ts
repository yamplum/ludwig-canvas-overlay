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
import { BoardReader } from "./boardReader";
import {
    compareWithBoard,
    countMarked,
    sameMask,
    type BoardComparison,
} from "./progress";
import {
    buildPixelOwnership,
    countOwnedPixels,
    paintOverlay,
    templatePixelAt,
    type PaintOptions,
} from "./draw";
import { PaletteHighlight } from "./paletteHighlight";
import { RefreshSnapshot } from "./refreshSnapshot";
import { BoardFrame } from "./boardFrame";
import { TemplateOutline } from "./templateOutline";
import { templateBounds } from "./templateBounds";
import { navigateTo } from "./navigate";
import { SitePanZoom } from "../site/panZoom";
import { onClickWithoutDrag } from "./clickWithoutDrag";
import type {
    BoardProgress,
    RenderedTemplate,
    RendererCallbacks,
    RenderOptions,
    Size,
    TemplateProgress,
} from "./types";

/** How often the board is compared with the templates. */
const BOARD_CHECK_INTERVAL_MS = 1000;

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
 *     boardParent
 *       wrapper              <- hidden while the board is loading
 *         canvas (source)    <- 16x9 placeholder size until the board loads
 *       img                  <- PNG of the board, shown only while loading
 *       frame (ours)         <- laid out like wrapper; holds a copy of img,
 *                               the snapshot, the overlay and the outline
 */
export class TemplateRenderer {
    private overlay: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;
    private boardParent: HTMLElement;
    private frame: BoardFrame;
    private previousBoardParentPosition: string | undefined;

    private snapshot: RefreshSnapshot;
    private outline: TemplateOutline;
    /** Re-places the outline when the site's view moves. */
    private zoomObserver = new MutationObserver(() => this.outline.refresh());
    private watchedZoomElement?: HTMLElement;
    private navigation = 0;
    private highlight = new PaletteHighlight();
    private observer: MutationObserver;
    private removeClickListeners: () => void;

    private board: Size = { width: 0, height: 0 };

    private templates: Template[] = [];
    private renderedTemplates: RenderedTemplate[] = [];
    /** Ownership of each board pixel, for renderedTemplates. */
    private owners: Int32Array = new Int32Array(0);
    private boardReader = new BoardReader();
    private comparison?: BoardComparison;
    private boardCheck: number;
    private lastProgressKey = "";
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

        this.frame = new BoardFrame(boardParent);
        this.snapshot = new RefreshSnapshot(this.frame, source);

        this.overlay = createOverlayCanvas();
        const context = this.overlay.getContext("2d");

        if (!context) {
            this.snapshot.destroy();
            this.frame.destroy();
            this.highlight.destroy();
            throw new Error("Could not create overlay canvas context");
        }

        this.context = context;
        this.frame.add(this.overlay);
        this.outline = new TemplateOutline(this.frame.element, () => this.board);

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
        this.frame.syncImage(boardImage);

        this.removeClickListeners = onClickWithoutDrag(source, {
            onClick: this.handleClick,
            onDragStart: () => {
                this.highlight.clear();
                this.setSelectedTemplate(undefined);
            },
        });

        this.syncDimensions();
        this.syncSnapshot();

        // Pixels placed on the board don't change the DOM, so poll.
        this.boardCheck = window.setInterval(
            this.checkBoard,
            BOARD_CHECK_INTERVAL_MS,
        );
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
            (after.focusMode &&
                (before.dimMode !== after.dimMode ||
                    before.highlight !== after.highlight))
        ) {
            void this.render();
        }
    }

    /** Outlines a template on the board (undefined removes the outline). */
    outlineTemplate(template: Template | undefined): void {
        this.watchZoom();
        void this.outline.show(template);
    }

    /**
     * Pans and zooms the site's view to a template. `obscuredRight` is the
     * width our panel covers on the right of the screen.
     */
    async navigateTo(template: Template, obscuredRight: number): Promise<void> {
        const navigation = ++this.navigation;
        const panZoom = SitePanZoom.find(this.source);
        const bounds = await templateBounds(template);
        if (!panZoom || !bounds || navigation !== this.navigation) return;

        await navigateTo({
            panZoom,
            frame: this.frame.element,
            board: this.board,
            bounds,
            obscuredRight,
            cancelled: () => navigation !== this.navigation,
        });
    }

    private watchZoom(): void {
        const element = SitePanZoom.find(this.source)?.element;
        if (!element || element === this.watchedZoomElement) return;

        this.zoomObserver.disconnect();
        this.zoomObserver.observe(element, {
            attributes: true,
            attributeFilter: ["style"],
        });
        this.watchedZoomElement = element;
    }

    destroy(): void {
        this.renderVersion++;
        this.animationTimer.clear();
        window.clearInterval(this.boardCheck);
        this.observer.disconnect();
        this.removeClickListeners();

        this.highlight.destroy();
        this.snapshot.destroy();
        this.navigation++;
        this.zoomObserver.disconnect();
        this.outline.destroy();
        this.overlay.remove();
        this.frame.destroy();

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
        this.owners = buildPixelOwnership(loaded, board);
        this.comparison = this.compareWithBoard();

        this.paint();
        // The templates may have changed even if the numbers didn't.
        this.lastProgressKey = "";
        this.reportProgress();

        this.scheduleNextFrame();
    }

    private paint(): void {
        paintOverlay(
            this.context,
            this.board,
            this.renderedTemplates,
            this.owners,
            paintOptions(this.options),
            this.comparison?.wrong,
        );
    }

    // -------------------------------------------------------------------------
    // Progress: comparing the templates with the board
    // -------------------------------------------------------------------------

    /** The comparison with the board as it is now, if it can be read. */
    private compareWithBoard(): BoardComparison | undefined {
        if (this.owners.length !== this.board.width * this.board.height) {
            return undefined;
        }

        const pixels = this.boardReader.read(
            this.source,
            this.getBoardImage(),
            this.board,
        );

        return (
            pixels &&
            compareWithBoard(
                this.renderedTemplates,
                this.owners,
                this.board,
                pixels,
            )
        );
    }

    private checkBoard = (): void => {
        if (document.hidden || this.renderedTemplates.length === 0) return;

        const comparison = this.compareWithBoard();
        if (!comparison) return;

        const changed = !sameMask(this.comparison?.wrong, comparison.wrong);
        this.comparison = comparison;

        if (changed) {
            this.paint();
            this.reportProgress();
        }
    };

    /** Sends the progress to the panel, if it changed since last time. */
    private reportProgress(): void {
        const templates = new Map<Template, TemplateProgress>();

        // A template with several images (layers) sums them.
        this.comparison?.perItem.forEach((progress, index) => {
            const { template } = this.renderedTemplates[index];
            const sum = templates.get(template) ?? { correct: 0, total: 0 };

            sum.correct += progress.correct;
            sum.total += progress.total;
            templates.set(template, sum);
        });

        const templatePixels = countOwnedPixels(this.owners);
        const progress: BoardProgress = {
            boardPixels: this.board.width * this.board.height,
            templatePixels,
            // Overlapping templates share pixels: count each pixel once.
            correctPixels: this.comparison
                ? templatePixels - countMarked(this.comparison.wrong)
                : undefined,
            templates,
        };

        const key = [
            progress.boardPixels,
            progress.templatePixels,
            progress.correctPixels,
            ...[...templates.values()].map((item) => item.correct),
        ].join(",");

        if (key === this.lastProgressKey) return;

        this.lastProgressKey = key;
        this.callbacks.onProgress?.(progress);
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

        this.frame.syncImage(this.getBoardImage());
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
        const changed = this.syncDimensions();
        this.frame.syncImage(this.getBoardImage());
        if (changed) void this.render();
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
        this.frame.setSize(this.board);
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
        highlight: options.focusHighlight ?? "remaining",
    };
}

function createOverlayCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.className = "ludwig-template-overlay";
    canvas.style.imageRendering = "pixelated";

    return canvas;
}
