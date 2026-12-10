/** Pointer movement (in CSS pixels) beyond which a press counts as a drag. */
const DRAG_THRESHOLD_PX = 3;

/**
 * Tells clicks apart from drags (panning the board) on `element`.
 * `onDragStart` fires once the pointer moves past the threshold;
 * `onClick` fires only for presses that were not drags.
 * Returns a function that removes the listeners.
 */
export function onClickWithoutDrag(
    element: HTMLElement,
    handlers: {
        onClick: (event: MouseEvent) => void;
        onDragStart: () => void;
    },
): () => void {
    let start: { x: number; y: number } | undefined;
    let dragged = false;

    const handlePointerDown = (event: PointerEvent) => {
        start = { x: event.clientX, y: event.clientY };
        dragged = false;
    };

    const handlePointerMove = (event: PointerEvent) => {
        if (!start || dragged) return;

        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;

        if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
            dragged = true;
            handlers.onDragStart();
        }
    };

    const handlePointerUp = () => {
        start = undefined;
    };

    const handleClick = (event: MouseEvent) => {
        if (dragged) {
            dragged = false;
            handlers.onDragStart();
            return;
        }

        handlers.onClick(event);
    };

    element.addEventListener("pointerdown", handlePointerDown);
    element.addEventListener("click", handleClick);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
        element.removeEventListener("pointerdown", handlePointerDown);
        element.removeEventListener("click", handleClick);
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerUp);
    };
}
