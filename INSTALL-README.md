# ZSHXJ World Map River FX — V14 upstream stability + downstream visibility

Base reference commit: `72c3d253c359d2fd2b4341e84241500b4563dbe4`

## Installation — direct copy, no scripts

1. Back up your current repository or create a git commit.
2. Unzip this archive into the repository root (the folder that contains `public/`).
3. Merge folders and overwrite matching files.
4. Open the game normally and use Ctrl + F5 for a hard reload.

## What V14 changes

V13 solved the old texture-crossfade problem, but the user feedback revealed two
new issues in real gameplay:

1. **Upper river twitching / jerking**
   - The narrow upstream channel could show overly active small traces.
   - In V14, the upper section now uses calmer traces with less lateral wander
     and a slightly slower motion profile.

2. **Lower river too slow / too sparse**
   - The downstream channel looked reasonable, but too few streaks were visible
     and their motion was too subtle.
   - In V14, the lower section now receives extra traces, higher speed, and
     slightly stronger visibility.

## V14 rendering design

V14 keeps the V13 persistent-trace idea, but makes it **region-aware**:

- **Upper section**
  - fewer aggressive side-to-side offsets
  - reduced wander amplitude
  - calmer speed range
  - intended result: remove the “抽动 / twitch” feeling

- **Middle section**
  - balanced bridging behaviour between upper and lower river

- **Lower section**
  - more traces overall
  - more short and medium streaks layered on the wide river
  - faster travel and slightly stronger alpha
  - intended result: easier to perceive downstream flow without waiting many seconds

## Code changes in this package

Only the river FX code and version stamps changed from V13:

- public/index.html
- public/app.js
- public/map-style.js
- public/map-styles/redrawn/map-viewport.js
- public/map-styles/redrawn/map-fx-renderer.js

River masks, centerline data, and cleaned river artwork are unchanged.

## Verification

- JavaScript syntax checked with Node.
- Archive CRC checked successfully.
- This package is built as a direct V13 replacement; no build step is required.

## Important note

If you still see old behaviour after copying files, do a **hard refresh**
(Ctrl + F5) or clear browser cache. Since earlier versions were tested many times,
caching can otherwise make it look as if the patch did not update.
