import { mountOverlay } from "./overlay/mount";

function initialize() {
    // Initialize page-specific functionality here.
    console.log("[Ludwig] Initializing");

    const overlay = mountOverlay();

    // Optional: expose cleanup for development.
    Object.assign(window, {
        __ludwigDestroy: () => {
            overlay.destroy();
        },
    });
}

initialize();
