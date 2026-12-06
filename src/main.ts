import { mountOverlay } from "./overlay/mount";

function initialize() {
    console.log("[Ludwig] Initializing");

    const overlay = mountOverlay();

    Object.assign(window, {
        __ludwigDestroy: () => {
            overlay.destroy();
        },
    });
}

if (document.readyState === "complete") {
    initialize();
} else {
    window.addEventListener("load", initialize, { once: true });
}
