# ZSHXJ River FX — direct-copy patch

Target project baseline:
- Commit: `72c3d253c359d2fd2b4341e84241500b4563dbe4`
- Feature: world-map river flow effect (first WebGL2 prototype)

## Install

1. Make a backup or commit your current working tree.
2. Extract this ZIP at the repository root (the directory that contains `public/`).
3. Allow the files to merge into the existing `public/` directory and overwrite files when prompted.
4. Do not move files individually: preserve the folder paths in this archive.
5. Start the project exactly as you normally do, then hard-refresh the browser (Ctrl+F5).

No BAT, PowerShell, npm install, build step, or third-party dependency is required.

## Files replaced

- `public/index.html` — cache-bust the app module URL.
- `public/app.js` — cache-bust the map-style module URL.
- `public/map-style.js` — cache-bust the redrawn map viewport module URL.
- `public/map-styles/redrawn/map-viewport.js` — mount/dispose the FX renderer and pause it during pan.

## Files added

- `public/map-styles/redrawn/map-fx-renderer.js`
- `public/assets/scenes/map-style-c054/fx/river-mask-core.png`
- `public/assets/scenes/map-style-c054/fx/river-mask-soft.png`
- `public/assets/scenes/map-style-c054/fx/river-flow.png`
- `public/assets/scenes/map-style-c054/fx/river-centerline.svg`
- `public/assets/scenes/map-style-c054/fx/river-centerline-points.json`

## Scope and behavior

- Enabled only for the redrawn world map (`artInCore` + 2048×1152 `contentBounds`).
- Chapter maps are unchanged.
- The FX canvas is a child of `.map-camera-scene`, so it pans with the artwork.
- It is positioned only over the 2048×1152 map core, not the mirrored overscan.
- `pointer-events:none`; location buttons remain clickable and above the canvas.
- Animation pauses while the player is dragging or keyboard-panning the map.
- Animation pauses when the tab is hidden or the window loses focus.
- `prefers-reduced-motion: reduce` renders one quiet, static frame instead of animating.
- If WebGL2 is unavailable or an asset fails to load, the map continues to work without the effect.
- No CSS files or task/marker business logic are changed.

## First-run verification

1. Open the world map. Long warm/cream streaks and shorter glints should be visibly traveling downstream inside the hand-drawn river mask.
2. For a one-time mask diagnostic, append `?mapFxDebug=1` to the game URL (or add it before the `#` if the URL uses a hash). The river area should appear as a translucent cyan overlay. Remove the parameter to return to normal rendering.
3. Open the browser console. A successful mount logs `[map-fx] river renderer ready`. If reduced motion is enabled, the console explains that the renderer is intentionally static.
2. Drag the map: the effect should remain aligned with the river and pause during the drag.
3. Release: the water shimmer should resume.
4. Click several location markers: clicks should behave exactly as before.
5. Navigate away and back: the renderer should be disposed and recreated without duplicate canvases.
6. Open a chapter map: it should have no river FX canvas.

The stronger shader changes only the visual treatment inside the existing mask; it does not expand the river area.

## Rollback

Restore the four replaced files from your backup/commit and delete:
- `public/map-styles/redrawn/map-fx-renderer.js`
- `public/assets/scenes/map-style-c054/fx/`

The patch does not modify save data, backend files, or database content.
