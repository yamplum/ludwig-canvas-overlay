# fast.ludwig.gg Pixel Canvas Overlay

Add this script to your userscript manager extension of choice (Violentmonkey, Tampermonkey, etc.; Greasemonkey 4 is not supported because it lacks the synchronous `GM_*` APIs): https://github.com/yamplum/ludwig-canvas-overlay/releases/latest/download/ludwig-overlay.user.js

100% organic AI slop (thanks Chappy).

![Example screenshot](assets/screenshot.png)

## Features
- Template list
- Template visibility toggles
- Multiple template sources
- Highlight template pixel color in the palette
- Support for templates in links (like `https://fast.ludwig.gg/place#charity=https://example.com/template.json`)
- Frame countdown and notification for multiframe templates
- Notification for free pixel refresh
- Focus mode (half/full canvas dim, half/full template pixel fill size)
- Total area counter for enabled templates
- and more...?

## For devs

Dev server with `pnpm run dev` (the local server functions as the script url; open and add, it will hot-reload afterwards).
Build with `pnpm run build`. Type-check with `pnpm run check`.