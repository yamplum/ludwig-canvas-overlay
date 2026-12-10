# fast.ludwig.gg Pixel Canvas Overlay

Add this script to your userscript manager extension of choice (Violentmonkey, Tampermonkey, Greasemonkey, etc.): https://github.com/yamplum/ludwig-canvas-overlay/releases/latest/download/ludwig-overlay.user.js

100% organic AI slop (thanks Chappy).

![Example screenshot](assets/screenshot.png)

## Features
- Template list with search and a "To do" view (unfinished templates, most
  pixels left first); hover a template to outline it on the board, click it
  to pan and zoom the board to it
- Template visibility toggles
- Multiple template sources
- Highlight template pixel color in the palette
- Support for templates in links (like `https://fast.ludwig.gg/place#charity=https://example.com/template.json`)
- Frame countdown and notification for multiframe templates
- Notification for free pixel refresh
- Progress per template and in total, with wrong pixels marked on the board
- Focus mode (half/full canvas dim, dot/filled template pixels, undim the
  whole template or only the pixels still to place)
- and more...?

## For devs

Dev server with `pnpm run dev` (the local server functions as the script url; open and add, it will hot-reload afterwards). Code changes hot-reload, but the userscript header does not: reinstall the dev script after changing the `userscript` options in `vite.config.ts`.
Build with `pnpm run build`. Type-check with `pnpm run check`.
### Project layout

```
src/
  main.ts            entry point: mounts the UI
  site/              everything that depends on fast.ludwig.gg's markup
                     (selectors in dom.ts); update here when the site changes
  templates/         template JSON: types, parsing, storage, animation timing,
                     frame-change watcher
  pixels/            downloading and caching template images (memory + IndexedDB)
  canvas/            drawing templates over the board
    controller.ts      re-attaches the renderer when the site swaps the canvas
    renderer.ts        follows the board, loads frames, handles clicks
    draw.ts            pure drawing functions
  lib/               small generic helpers (requests, timers, LRU cache, URLs)
  ui/                the Svelte panel, mounted in a shadow root
    App.svelte         wires everything together
    state/             shared state: settings (persisted), sources, visibility
    notifications/     desktop notifications and sound
    components/        panel components, by section
    styles/            CSS, one file per area, bundled by index.css
```
