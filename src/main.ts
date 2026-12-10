import { preloadStorage } from "./lib/gmStorage";
import { mountOverlay } from "./ui/mount";

async function initialize() {
    console.log("[Ludwig] Initializing");

    // Settings are read synchronously by the UI; load them first.
    await preloadStorage();

    mountOverlay();
}

if (document.readyState === "complete") {
    void initialize();
} else {
    window.addEventListener("load", () => void initialize(), { once: true });
}
