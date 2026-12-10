import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import monkey from "vite-plugin-monkey";
import packageJson from "./package.json";

// https://vitejs.dev/config/
export default defineConfig({
    define: {
        __USERSCRIPT_VERSION__: JSON.stringify(packageJson.version),
    },

    plugins: [
        svelte(),
        monkey({
            entry: "src/main.ts",
            userscript: {
                name: "Ludwig Canvas Overlay",
                namespace: "npm/vite-plugin-monkey",
                version: packageJson.version,

                downloadURL:
                    "https://github.com/yamplum/ludwig-canvas-overlay/releases/latest/download/ludwig-overlay.user.js",
                updateURL:
                    "https://github.com/yamplum/ludwig-canvas-overlay/releases/latest/download/ludwig-overlay.user.js",

                // Trailing * so that /place?charity=... links also match.
                match: ["https://fast.ludwig.gg/place*"],

                grant: [
                    "GM_getValue",
                    "GM_setValue",
                    "GM_xmlhttpRequest",
                    "GM_notification",
                ],

                connect: ["*"],

                "run-at": "document-idle",
            },
        }),
    ],
});
