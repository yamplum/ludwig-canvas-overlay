import { mount, unmount } from "svelte";
import App from "./App.svelte";
import style from "./styles/index.css?inline";

export function mountOverlay() {
    const host = document.createElement("div");
    host.id = "ludwig-overlay-root";

    Object.assign(host.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483647",
        pointerEvents: "none",
    });

    const shadow = host.attachShadow({ mode: "open" });

    const stylesheet = document.createElement("style");
    stylesheet.textContent = style;

    const target = document.createElement("div");

    shadow.append(stylesheet, target);
    document.documentElement.append(host);

    const app = mount(App, { target });

    return {
        destroy() {
            unmount(app);
            host.remove();
        },
    };
}
