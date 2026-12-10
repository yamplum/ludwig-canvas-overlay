import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import monkey from "vite-plugin-monkey";
import packageJson from "./package.json";

// https://vitejs.dev/config/
export default defineConfig({
    define: {
        __USERSCRIPT_VERSION__: JSON.stringify(packageJson.version),
    },

    // vite-plugin-monkey's client module (imported as "$") has a key baked
    // in that is derived from the userscript header. Pre-bundled, it is
    // served as "immutable" under a URL that doesn't change with the header,
    // so after a header change browsers kept a stale copy whose key didn't
    // match the installed dev script, and every GM function was undefined
    // until a hard refresh. Unbundled, it is revalidated on every load.
    optimizeDeps: {
        exclude: ["vite-plugin-monkey/dist/client"],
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

                // GM.* (Greasemonkey 4 style) works in every current manager.
                // After changing this list, reinstall the dev script: the
                // installed copy keeps the grants it was installed with.
                grant: [
                    "GM.getValue",
                    "GM.setValue",
                    "GM.xmlHttpRequest",
                    "GM.notification",
                ],

                connect: ["*"],

                "run-at": "document-idle",
            },
        }),
    ],
});
