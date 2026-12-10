/**
 * The site's board pan/zoom (the "panzoom" library). Its state is private
 * to the page, but it applies the view as a CSS transform we can read, and
 * it is driven by plain mouse and wheel events on its container, so we move
 * the view by sending the events a user's mouse would.
 *
 * The site places pixels on pointer events on the canvas itself, which
 * these events never reach.
 */
export class SitePanZoom {
    private constructor(
        /** The element the library transforms. */
        private readonly content: HTMLElement,
        /** Its parent, which the library listens on. */
        private readonly owner: HTMLElement,
    ) {}

    /** Finds the pan/zoom element around the board canvas. */
    static find(canvas: HTMLCanvasElement): SitePanZoom | undefined {
        for (
            let element = canvas.parentElement;
            element?.parentElement;
            element = element.parentElement
        ) {
            if (element.style.transform.startsWith("matrix(")) {
                return new SitePanZoom(element, element.parentElement);
            }
        }

        return undefined;
    }

    /** The element whose style changes whenever the view moves. */
    get element(): HTMLElement {
        return this.content;
    }

    /** The part of the screen the board is shown in. */
    get viewport(): DOMRect {
        return this.owner.getBoundingClientRect();
    }

    get scale(): number {
        const match = this.content.style.transform.match(/matrix\(\s*([-\d.e]+)/);
        return match ? Number(match[1]) : 1;
    }

    /**
     * Zooms by `ratio` (clamped to 0.75–1.25, the most one wheel step can
     * do) keeping the given client point in place.
     */
    zoomAt(clientX: number, clientY: number, ratio: number): void {
        const clamped = Math.min(1.25, Math.max(0.75, ratio));
        // The library zooms by 1 - sign(deltaY) * min(0.25, |deltaY| / 128).
        const deltaY = (1 - clamped) * 128;
        if (deltaY === 0) return;

        this.owner.dispatchEvent(
            new WheelEvent("wheel", {
                clientX,
                clientY,
                deltaY,
                deltaMode: WheelEvent.DOM_DELTA_PIXEL,
                bubbles: true,
                cancelable: true,
            }),
        );
    }

    /** Moves the view by the given number of screen pixels. */
    panBy(dx: number, dy: number): void {
        const rect = this.owner.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const init = { button: 0, bubbles: true, cancelable: true };

        // All at once: the library's inertia is sampled per animation frame,
        // so a drag that ends in the same frame doesn't keep sliding.
        this.owner.dispatchEvent(
            new MouseEvent("mousedown", { ...init, buttons: 1, clientX: x, clientY: y }),
        );
        document.dispatchEvent(
            new MouseEvent("mousemove", {
                ...init,
                buttons: 1,
                clientX: x + dx,
                clientY: y + dy,
            }),
        );
        document.dispatchEvent(
            new MouseEvent("mouseup", { ...init, clientX: x + dx, clientY: y + dy }),
        );
    }
}
