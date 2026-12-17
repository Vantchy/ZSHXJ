# ZSHXJ Cloud FX V5 — village and lowland cloud coverage expansion

## Baseline

This is an incremental upgrade from the previously approved Cloud FX V4.
The current public `main` entry points still reference River FX V14 and do not
yet include Cloud FX; this archive includes the full V4 cloud mounting path
and upgrades it to V5.

## What changed

- Existing 22 cloud banks are preserved.
- 14 additional thin cloud banks are added, for **36 total banks**.
- New banks fill previously quiet spaces across northern settlements,
  central villages, eastern fields, coastal hamlets and southern foothills.
- Each new bank keeps the approved left-to-right drift and fades out before
  wrapping to its start. Different phases prevent all clouds from disappearing
  together.
- The new clouds are deliberately thinner than the main mountain banks, so
  village roofs and location labels remain readable.
- The region mask is expanded to allow cloud wisps in the added areas.
  Existing V4 mask coverage is never reduced.
- Default density remains `mapCloudStrength=1.3`, the level the user approved.

## Interaction and compatibility

- Canvas2D cloud layer remains `pointer-events:none`.
- City / village markers stay on top and remain clickable.
- River FX V14 is not replaced.
- Existing cloud atlas shapes, cloud-bank motion model, map art, tasks,
  locations and saves are unchanged.
- Cloud animation still pauses during map movement, browser tab hiding,
  loss of focus, and reduced-motion preference.

## Install

1. Back up the project or make a Git commit.
2. Extract this ZIP at the repository root (the folder containing `public/`).
3. Merge the `public` folder and overwrite matching files.
4. Start the game normally and press Ctrl+F5.

No BAT, PowerShell, npm install, or build step is required.

## Files in this archive

Replaced:
- `public/index.html`
- `public/app.js`
- `public/map-style.js`
- `public/map-styles/redrawn/map-viewport.js`
- `public/map-styles/redrawn/map-cloud-fx.js`
- `public/assets/scenes/map-style-c054/fx/cloud-region-mask.png`

Included cloud atlas:
- `public/assets/scenes/map-style-c054/fx/cloud-bank-atlas.png`

## Optional checks

- `?mapCloudStrength=1.3` — approved density; now also the default
- `?mapCloudStrength=1.0` — lighter
- `?mapCloudOff=1` — disable clouds for comparison
- `?mapCloudDebug=1` — show the permitted cloud area in cyan

If a query string already exists, append parameters with `&`.

## Verification

- JavaScript syntax checks passed.
- ZIP CRC integrity passed.
- Isolated Chromium rendered all 36 banks at multiple times.
- The cloud canvas remained click-through; sample location button click passed.
- Actual full-game visual and performance check still requires the user's browser.

## Rollback

Restore the five code files and `cloud-region-mask.png` from V4 or Git.
The cloud atlas can remain in place without affecting the older version.
