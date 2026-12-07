import type { Template } from "./types";
import { fetchImageBlobUrl } from "./request";

export type RenderMode = "color" | "index";

export interface RenderOptions {
    mode: RenderMode;
    focusMode?: boolean;
    templateDisplayMode?: "off" | "half" | "full";
    focusDimMode?: "partial" | "full";
    keepCanvasVisibleDuringRefresh?: boolean;
}

interface RenderedTemplate {
    template: Template;
    sourceUrl: string;
    pixels: ImageData;
}

const IMAGE_CACHE_TTL_MS = 5 * 60 * 1000;
const PIXEL_CACHE_TTL_MS = 5 * 60 * 1000;
const PIXEL_CACHE_MAX_ENTRIES = 256;
const PIXEL_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const IMAGE_CACHE_MAX_ENTRIES = 128;

interface ImageCacheEntry {
    promise: Promise<HTMLImageElement>;
    expiresAt: number;
}

interface PixelCacheEntry {
    pixels: ImageData;
    expiresAt: number;
}

const imageCache = new Map<string, ImageCacheEntry>();
const pixelCache = new Map<string, PixelCacheEntry>();
let pixelCacheBytes = 0;

function loadImage(url: string): Promise<HTMLImageElement> {
    const now = Date.now();

    for (const [key, entry] of imageCache) {
        if (entry.expiresAt <= now) imageCache.delete(key);
    }

    let cached = imageCache.get(url);
    if (cached) {
        imageCache.delete(url);
        imageCache.set(url, cached);
    }

    if (!cached) {
        const entry: ImageCacheEntry = {
            expiresAt: Number.POSITIVE_INFINITY,
            promise: Promise.resolve().then(async () => {
                const blobUrl = await fetchImageBlobUrl(url);

                try {
                    const image = new Image();

                    await new Promise<void>((resolve, reject) => {
                        image.onload = () => resolve();
                        image.onerror = () =>
                            reject(
                                new Error(
                                    `Failed to load template image: ${url}`,
                                ),
                            );
                        image.src = blobUrl;
                    });

                    entry.expiresAt = Date.now() + IMAGE_CACHE_TTL_MS;
                    return image;
                } finally {
                    URL.revokeObjectURL(blobUrl);
                }
            }),
        };

        cached = entry;
        imageCache.set(url, entry);

        while (imageCache.size > IMAGE_CACHE_MAX_ENTRIES) {
            const oldestKey = imageCache.keys().next().value;
            if (oldestKey === undefined) break;
            imageCache.delete(oldestKey);
        }

        entry.promise.catch(() => {
            if (imageCache.get(url) === entry) {
                imageCache.delete(url);
            }
        });
    }

    return cached.promise;
}

interface PersistentPixelEntry {
    key: string;
    width: number;
    height: number;
    data: ArrayBuffer;
    expiresAt: number;
    byteLength: number;
}

const PIXEL_CACHE_DB_NAME = "ludwig-template-cache";
const PIXEL_CACHE_DB_VERSION = 1;
const PIXEL_CACHE_STORE = "pixels";

let pixelCacheDbPromise: Promise<IDBDatabase | null> | undefined;

function openPixelCacheDb(): Promise<IDBDatabase | null> {
    if (pixelCacheDbPromise) return pixelCacheDbPromise;

    pixelCacheDbPromise = new Promise((resolve) => {
        if (!("indexedDB" in window)) {
            resolve(null);
            return;
        }

        const request = indexedDB.open(
            PIXEL_CACHE_DB_NAME,
            PIXEL_CACHE_DB_VERSION,
        );

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(PIXEL_CACHE_STORE)) {
                db.createObjectStore(PIXEL_CACHE_STORE, { keyPath: "key" });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
    });

    return pixelCacheDbPromise;
}

function getMemoryPixels(key: string): ImageData | undefined {
    const now = Date.now();

    for (const [cacheKey, entry] of pixelCache) {
        if (entry.expiresAt <= now) {
            pixelCache.delete(cacheKey);
            pixelCacheBytes -= entry.pixels.data.byteLength;
        }
    }

    const cached = pixelCache.get(key);
    if (!cached || cached.expiresAt <= now) return undefined;

    pixelCache.delete(key);
    pixelCache.set(key, cached);
    return cached.pixels;
}

function rememberPixels(key: string, pixels: ImageData) {
    const existing = pixelCache.get(key);
    if (existing) {
        pixelCacheBytes -= existing.pixels.data.byteLength;
        pixelCache.delete(key);
    }

    pixelCache.set(key, {
        pixels,
        expiresAt: Date.now() + PIXEL_CACHE_TTL_MS,
    });
    pixelCacheBytes += pixels.data.byteLength;

    while (
        pixelCache.size > PIXEL_CACHE_MAX_ENTRIES ||
        pixelCacheBytes > PIXEL_CACHE_MAX_BYTES
    ) {
        const oldestKey = pixelCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = pixelCache.get(oldestKey);
        pixelCache.delete(oldestKey);
        if (oldest) pixelCacheBytes -= oldest.pixels.data.byteLength;
    }
}

async function readPersistentPixels(
    key: string,
): Promise<ImageData | undefined> {
    const db = await openPixelCacheDb();
    if (!db) return undefined;

    return new Promise((resolve) => {
        try {
            const transaction = db.transaction(PIXEL_CACHE_STORE, "readonly");
            const request = transaction.objectStore(PIXEL_CACHE_STORE).get(key);

            request.onsuccess = () => {
                const entry = request.result as
                    PersistentPixelEntry | undefined;

                if (!entry) {
                    resolve(undefined);
                    return;
                }

                if (
                    entry.expiresAt <= Date.now() ||
                    !(entry.data instanceof ArrayBuffer) ||
                    !Number.isInteger(entry.width) ||
                    !Number.isInteger(entry.height) ||
                    entry.width <= 0 ||
                    entry.height <= 0
                ) {
                    void deletePersistentPixels(key);
                    resolve(undefined);
                    return;
                }

                try {
                    resolve(
                        new ImageData(
                            new Uint8ClampedArray(entry.data),
                            entry.width,
                            entry.height,
                        ),
                    );
                } catch {
                    void deletePersistentPixels(key);
                    resolve(undefined);
                }
            };

            request.onerror = () => resolve(undefined);
        } catch {
            resolve(undefined);
        }
    });
}

async function deletePersistentPixels(key: string) {
    const db = await openPixelCacheDb();
    if (!db) return;

    try {
        const transaction = db.transaction(PIXEL_CACHE_STORE, "readwrite");
        transaction.objectStore(PIXEL_CACHE_STORE).delete(key);
    } catch {
        // Persistent caching is optional; rendering must still work without it.
    }
}

async function writePersistentPixels(key: string, pixels: ImageData) {
    if (pixels.data.byteLength > PIXEL_CACHE_MAX_BYTES) return;

    const db = await openPixelCacheDb();
    if (!db) return;

    const entry: PersistentPixelEntry = {
        key,
        width: pixels.width,
        height: pixels.height,
        data: pixels.data.slice().buffer as ArrayBuffer,
        expiresAt: Date.now() + PIXEL_CACHE_TTL_MS,
        byteLength: pixels.data.byteLength,
    };

    try {
        const transaction = db.transaction(PIXEL_CACHE_STORE, "readwrite");
        const store = transaction.objectStore(PIXEL_CACHE_STORE);
        store.put(entry);

        const getAll = store.getAll();
        getAll.onsuccess = () => {
            const entries = (getAll.result as PersistentPixelEntry[]).filter(
                (item) => item.key !== key,
            );

            let totalBytes = entry.byteLength;
            for (const item of entries) {
                if (item.expiresAt > Date.now()) {
                    totalBytes += item.byteLength || item.data.byteLength;
                }
            }

            entries.sort((a, b) => a.expiresAt - b.expiresAt);

            let retainedEntries =
                entries.filter((item) => item.expiresAt > Date.now()).length +
                1;

            for (const item of entries) {
                if (
                    item.expiresAt <= Date.now() ||
                    totalBytes > PIXEL_CACHE_MAX_BYTES ||
                    retainedEntries > PIXEL_CACHE_MAX_ENTRIES
                ) {
                    store.delete(item.key);
                    if (item.expiresAt > Date.now()) {
                        totalBytes -= item.byteLength || item.data.byteLength;
                        retainedEntries--;
                    }
                }
            }
        };
    } catch {
        // Quota errors and unavailable IndexedDB must not block rendering.
    }
}

async function getTemplatePixels(
    url: string,
    frameIndex: number,
    frameWidth: number | undefined,
): Promise<ImageData | null> {
    const key = `${url}\u0000${frameIndex}\u0000${frameWidth ?? "auto"}`;

    const memoryCached = getMemoryPixels(key);
    if (memoryCached) return memoryCached;

    const persistentCached = await readPersistentPixels(key);
    if (persistentCached) {
        rememberPixels(key, persistentCached);
        return persistentCached;
    }

    const image = await loadImage(url);
    const actualFrameWidth = frameWidth ?? image.naturalWidth;
    const sourceX = frameIndex * actualFrameWidth;
    const cropWidth = Math.min(actualFrameWidth, image.naturalWidth - sourceX);

    if (cropWidth <= 0) return null;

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

    const pixels = tempContext.getImageData(0, 0, temp.width, temp.height);
    rememberPixels(key, pixels);
    void writePersistentPixels(key, pixels);

    return pixels;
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

    const elapsedFrames = Math.floor((now - startTimestamp) / secondsPerFrame);

    return Math.min(frameCount - 1, Math.max(0, elapsedFrames));
}

export class TemplateRenderer {
    private overlay: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;

    private refreshSnapshot: HTMLCanvasElement;

    private attributeObserver: MutationObserver;
    private overlayParent: HTMLElement;
    private previousOverlayParentPosition: string | undefined;
    private refreshingImage?: HTMLImageElement;
    private refreshDimensions?: { width: number; height: number };

    private lastWrapperInvisible: boolean;
    private hasCompletedInitialLoad: boolean;
    private hasStartedRefresh = false;

    private templates: Template[] = [];
    private renderedTemplates: RenderedTemplate[] = [];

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

    private captureRefreshSnapshot() {
        if (this.options.keepCanvasVisibleDuringRefresh !== true) return;

        const width = this.source.width;
        const height = this.source.height;

        if (width <= 0 || height <= 0) return;

        try {
            this.refreshSnapshot.width = width;
            this.refreshSnapshot.height = height;

            const context = this.refreshSnapshot.getContext("2d");
            if (!context) return;

            context.clearRect(0, 0, width, height);
            context.drawImage(this.source, 0, 0, width, height);
        } catch (error) {
            console.warn(
                "[Ludwig] Could not capture canvas before refresh:",
                error,
            );
        }
    }

    private syncRefreshSnapshot() {
        const wrapper = this.source.parentElement;
        const isRefreshing =
            this.hasStartedRefresh &&
            wrapper?.classList.contains("invisible") === true;

        if (
            isRefreshing &&
            this.options.keepCanvasVisibleDuringRefresh === true
        ) {
            if (this.refreshSnapshot.style.display !== "block") {
                this.captureRefreshSnapshot();
            }

            this.refreshSnapshot.style.display = "block";
        } else {
            this.refreshSnapshot.style.display = "none";
        }
    }

    constructor(
        private source: HTMLCanvasElement,
        private onTemplateSelected?: (template: Template | undefined) => void,
    ) {
        const parent = source.parentElement;
        const overlayParent = parent?.parentElement;

        if (!parent || !overlayParent) {
            throw new Error("Canvas or its grandparent element is missing");
        }

        this.overlayParent = overlayParent;
        this.lastWrapperInvisible = parent.classList.contains("invisible");

        this.hasCompletedInitialLoad =
            source.width > 0 &&
            source.height > 0 &&
            !(source.width === 16 && source.height === 9);

        const parentStyle = getComputedStyle(overlayParent);
        if (
            parentStyle.position === "static" &&
            parentStyle.transform === "none"
        ) {
            this.previousOverlayParentPosition = overlayParent.style.position;
            overlayParent.style.position = "relative";
        }

        this.refreshSnapshot = document.createElement("canvas");
        this.refreshSnapshot.className = "ludwig-refresh-snapshot";

        Object.assign(this.refreshSnapshot.style, {
            position: "absolute",
            inset: "0",
            width: "100%",
            height: "100%",
            objectFit: "contain",
            objectPosition: "center",
            pointerEvents: "none",
            imageRendering: "pixelated",
            zIndex: "2147483645",
            display: "none",
        });

        this.overlayParent.appendChild(this.refreshSnapshot);

        this.overlay = document.createElement("canvas");
        this.overlay.className = "ludwig-template-overlay";

        Object.assign(this.overlay.style, {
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

        const context = this.overlay.getContext("2d");

        if (!context) {
            this.refreshSnapshot.remove();
            throw new Error("Could not create overlay canvas context");
        }

        this.context = context;
        this.overlayParent.appendChild(this.overlay);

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

        this.attributeObserver = new MutationObserver((records) => {
            let siblingChanged = false;

            for (const record of records) {
                if (
                    record.type === "attributes" &&
                    record.target === this.source.parentElement &&
                    record.attributeName === "class"
                ) {
                    const wrapper = this.source.parentElement;
                    const isInvisible =
                        wrapper?.classList.contains("invisible") === true;

                    if (
                        isInvisible &&
                        !this.lastWrapperInvisible &&
                        this.hasCompletedInitialLoad
                    ) {
                        this.hasStartedRefresh = true;
                    }

                    this.lastWrapperInvisible = isInvisible;
                    this.syncRefreshSnapshot();
                }

                if (
                    record.type === "attributes" &&
                    record.target === this.source &&
                    (record.attributeName === "width" ||
                        record.attributeName === "height")
                ) {
                    if (
                        this.source.width > 0 &&
                        this.source.height > 0 &&
                        !(this.source.width === 16 && this.source.height === 9)
                    ) {
                        this.hasCompletedInitialLoad = true;
                    }
                }

                if (record.type !== "childList") continue;

                siblingChanged = true;

                for (const node of record.addedNodes) {
                    if (
                        node instanceof HTMLImageElement &&
                        node.parentElement === this.overlayParent
                    ) {
                        if (this.sourceWidth > 0 && this.sourceHeight > 0) {
                            this.refreshDimensions = {
                                width: this.sourceWidth,
                                height: this.sourceHeight,
                            };
                            this.refreshingImage = node;
                        } else {
                            this.watchInitialBoardImage(node);
                        }
                    }
                }

                for (const node of record.removedNodes) {
                    if (node === this.refreshingImage) {
                        this.refreshingImage = undefined;
                        this.refreshDimensions = undefined;
                    }
                }
            }

            if (this.refreshingImage) return;

            const dimensionsChanged = this.syncDimensions();

            if (dimensionsChanged || siblingChanged) {
                void this.render();
            }
        });

        this.attributeObserver.observe(source, {
            attributes: true,
            attributeFilter: ["width", "height", "class", "style"],
        });

        this.attributeObserver.observe(source.parentElement, {
            attributes: true,
            attributeFilter: ["class"],
        });

        this.attributeObserver.observe(this.overlayParent, {
            childList: true,
        });

        const initialBoardImage = this.getBoardImage();
        if (initialBoardImage) {
            this.watchInitialBoardImage(initialBoardImage);
        }

        this.source.addEventListener("click", this.handleCanvasClick);

        this.source.addEventListener("pointerdown", this.handlePointerDown);
        window.addEventListener("pointermove", this.handlePointerMove);
        window.addEventListener("pointerup", this.handlePointerUp);
        window.addEventListener("pointercancel", this.handlePointerUp);

        window.addEventListener(
            "scroll",
            this.handleWindowGeometryChange,
            true,
        );
        window.addEventListener("resize", this.handleWindowGeometryChange);

        this.syncDimensions();
        this.syncRefreshSnapshot();
    }

    private getBoardImage(): HTMLImageElement | undefined {
        for (const child of this.overlayParent.children) {
            if (child instanceof HTMLImageElement) {
                return child;
            }
        }

        return undefined;
    }

    private handleBoardImageLoad = () => {
        if (this.refreshingImage) return;

        if (this.syncDimensions()) {
            void this.render();
        }
    };

    private watchInitialBoardImage(image: HTMLImageElement) {
        image.addEventListener("load", this.handleBoardImageLoad, {
            once: true,
        });

        if (
            image.complete &&
            image.naturalWidth > 0 &&
            image.naturalHeight > 0
        ) {
            this.handleBoardImageLoad();
        }
    }

    private handleWindowGeometryChange = () => {
        this.syncHighlightPosition();
    };

    private syncDimensions(): boolean {
        if (this.refreshingImage) {
            const cached = this.refreshDimensions;

            if (cached && cached.width > 0 && cached.height > 0) {
                this.sourceWidth = cached.width;
                this.sourceHeight = cached.height;

                if (
                    this.overlay.width !== cached.width * 9 ||
                    this.overlay.height !== cached.height * 9
                ) {
                    const previous = document.createElement("canvas");
                    previous.width = this.overlay.width;
                    previous.height = this.overlay.height;
                    const previousContext = previous.getContext("2d");

                    if (
                        previousContext &&
                        previous.width > 0 &&
                        previous.height > 0
                    ) {
                        previousContext.drawImage(this.overlay, 0, 0);
                    }

                    this.overlay.width = cached.width * 9;
                    this.overlay.height = cached.height * 9;
                    this.context.imageSmoothingEnabled = false;

                    if (
                        previousContext &&
                        previous.width > 0 &&
                        previous.height > 0
                    ) {
                        this.context.drawImage(
                            previous,
                            0,
                            0,
                            cached.width * 9,
                            cached.height * 9,
                        );
                    }
                }
            }

            return false;
        }

        let width = this.source.width;
        let height = this.source.height;

        if (width === 16 && height === 9) {
            const image = this.getBoardImage();

            if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
                width = image.naturalWidth;
                height = image.naturalHeight;

                // Update the real source canvas dimensions, not just
                // the overlay's internal drawing dimensions.
                if (
                    this.source.width !== width ||
                    this.source.height !== height
                ) {
                    this.source.width = width;
                    this.source.height = height;
                }

                this.hasCompletedInitialLoad = true;
            } else {
                return false;
            }
        }

        if (width <= 0 || height <= 0) return false;

        const sourceDimensionsChanged =
            width !== this.sourceWidth || height !== this.sourceHeight;

        const overlayDimensionsChanged =
            this.overlay.width !== width * 9 ||
            this.overlay.height !== height * 9;

        if (!sourceDimensionsChanged && !overlayDimensionsChanged) {
            return false;
        }

        this.sourceWidth = width;
        this.sourceHeight = height;

        if (overlayDimensionsChanged) {
            const previous = document.createElement("canvas");
            previous.width = this.overlay.width;
            previous.height = this.overlay.height;
            const previousContext = previous.getContext("2d");

            if (
                previousContext &&
                this.overlay.width > 0 &&
                this.overlay.height > 0
            ) {
                previousContext.drawImage(this.overlay, 0, 0);
            }

            this.overlay.width = width * 9;
            this.overlay.height = height * 9;
            this.context.imageSmoothingEnabled = false;

            if (previousContext && previous.width > 0 && previous.height > 0) {
                this.context.drawImage(previous, 0, 0, width * 9, height * 9);
            }
        }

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

        this.syncRefreshSnapshot();

        const focusMode = this.options.focusMode === true;
        const templateDisplayMode = focusMode
            ? (this.options.templateDisplayMode ?? "off")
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

    async getFirstOpaquePixel(
        template: Template,
    ): Promise<{ x: number; y: number } | undefined> {
        const sourceUrl = template.sources[0];

        if (!sourceUrl) return undefined;

        let rendered = this.renderedTemplates.find(
            (item) =>
                item.template === template && item.sourceUrl === sourceUrl,
        );

        if (!rendered) {
            await this.render();

            rendered = this.renderedTemplates.find(
                (item) =>
                    item.template === template && item.sourceUrl === sourceUrl,
            );
        }

        if (!rendered) return undefined;

        const { pixels } = rendered;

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

            if (currentFrame >= frameCount - 1) continue;

            const nextBoundary =
                now < startTimestamp
                    ? startTimestamp
                    : startTimestamp + (currentFrame + 1) * secondsPerFrame;

            nextFrameTimestamp = Math.min(nextFrameTimestamp, nextBoundary);
        }

        if (!Number.isFinite(nextFrameTimestamp)) return;

        const delay = Math.max(0, (nextFrameTimestamp - now) * 1000);

        this.animationTimer = window.setTimeout(() => {
            this.animationTimer = undefined;
            void this.render();
        }, delay + 5);
    }

    async render() {
        this.clearAnimationTimer();

        const version = ++this.renderVersion;
        const renderTimestamp = Date.now() / 1000;

        const imageJobs = this.templates.flatMap((template) =>
            template.sources.map(async (url) => {
                try {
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
                            : undefined;
                    const pixels = await getTemplatePixels(
                        url,
                        frameIndex,
                        frameWidth,
                    );

                    if (!pixels) {
                        console.error(
                            "[Ludwig] Animation frame is outside the source image:",
                            template.name,
                            url,
                            frameIndex,
                        );
                        return null;
                    }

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

        if (this.refreshingImage) return;

        this.syncDimensions();

        if (this.sourceWidth <= 0 || this.sourceHeight <= 0) return;

        this.renderedTemplates = loaded.filter(
            (item): item is RenderedTemplate => item !== null,
        );

        const ctx = this.context;

        const scaleX = this.overlay.width / this.sourceWidth;
        const scaleY = this.overlay.height / this.sourceHeight;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);

        const focusMode = this.options.focusMode === true;
        const templateDisplayMode = this.options.templateDisplayMode ?? "half";
        const focusDimMode = this.options.focusDimMode ?? "partial";

        if (focusMode) {
            ctx.fillStyle =
                focusDimMode === "full"
                    ? "rgba(0, 0, 0, 1)"
                    : "rgba(0, 0, 0, 0.55)";
            ctx.fillRect(0, 0, this.overlay.width, this.overlay.height);
        }

        const occupied = new Uint8Array(this.sourceWidth * this.sourceHeight);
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
                        pixelX < 0 ||
                        pixelY < 0 ||
                        pixelX >= this.sourceWidth ||
                        pixelY >= this.sourceHeight
                    )
                        continue;

                    const occupiedIndex = pixelY * this.sourceWidth + pixelX;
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
                    totalPixels: this.sourceWidth * this.sourceHeight,
                },
            }),
        );

        if (focusMode) {
            for (let pixelY = 0; pixelY < this.sourceHeight; pixelY++) {
                for (let pixelX = 0; pixelX < this.sourceWidth; pixelX++) {
                    if (!occupied[pixelY * this.sourceWidth + pixelX]) continue;

                    const left = Math.round(pixelX * scaleX);
                    const top = Math.round(pixelY * scaleY);
                    const right = Math.round((pixelX + 1) * scaleX);
                    const bottom = Math.round((pixelY + 1) * scaleY);
                    ctx.clearRect(
                        left,
                        top,
                        Math.max(1, right - left),
                        Math.max(1, bottom - top),
                    );
                }
            }
        }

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
                            pixelX < 0 ||
                            pixelY < 0 ||
                            pixelX >= this.sourceWidth ||
                            pixelY >= this.sourceHeight
                        )
                            continue;

                        let claimedByEarlierTemplate = false;
                        for (const earlier of this.renderedTemplates) {
                            if (earlier === item) break;
                            const localX = pixelX - earlier.template.x;
                            const localY = pixelY - earlier.template.y;
                            if (
                                localX >= 0 &&
                                localY >= 0 &&
                                localX < earlier.pixels.width &&
                                localY < earlier.pixels.height &&
                                earlier.pixels.data[
                                    (localY * earlier.pixels.width + localX) *
                                        4 +
                                        3
                                ] > 0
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
                            width = Math.max(
                                1,
                                Math.round((pixelX + 1) * scaleX) - left,
                            );
                            height = Math.max(
                                1,
                                Math.round((pixelY + 1) * scaleY) - top,
                            );
                        } else {
                            const targetSize = Math.min(scaleX, scaleY) * 0.5;
                            const size = Math.max(
                                1,
                                Math.round((targetSize - 1) / 2) * 2 + 1,
                            );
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

        this.attributeObserver.disconnect();

        this.source.removeEventListener("click", this.handleCanvasClick);

        this.source.removeEventListener("pointerdown", this.handlePointerDown);
        window.removeEventListener("pointermove", this.handlePointerMove);
        window.removeEventListener("pointerup", this.handlePointerUp);
        window.removeEventListener("pointercancel", this.handlePointerUp);

        window.removeEventListener(
            "scroll",
            this.handleWindowGeometryChange,
            true,
        );
        window.removeEventListener("resize", this.handleWindowGeometryChange);

        this.highlight.remove();
        this.refreshSnapshot.remove();
        this.overlay.remove();

        if (this.previousOverlayParentPosition !== undefined) {
            this.overlayParent.style.position =
                this.previousOverlayParentPosition;
        }

        this.setSelectedTemplate(undefined);

        this.renderedTemplates = [];
    }
}
