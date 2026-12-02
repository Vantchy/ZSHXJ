import { createPannableMap as classicCamera } from './map-viewport.js?v=cinnabar-caption-clearance';
import { mountActiveStoryLocators as classicLocators } from './story-location-marker.js?v=cinnabar';
import { WORLD_MAP_SITES as classicSites } from './world-map-sites.js';
import { createPannableMap as redrawnCamera } from './map-styles/redrawn/map-viewport.js?v=overscan-2';
import { mountActiveStoryLocators as redrawnLocators } from './map-styles/redrawn/story-location-marker.js';
import { WORLD_MAP_SITES as redrawnSites } from './map-styles/redrawn/world-map-sites.js';
import { WORLD_ARTWORK, chapterMapArtwork } from './map-styles/redrawn/map-artwork.js';

const KEY = 'zshxj.map.style.v1';
export function createMapStylePreference(storage) {
  let value = 'classic';
  try { if (storage?.getItem(KEY) === 'redrawn') value = 'redrawn'; } catch {}
  return {
    get: () => value,
    set(next) {
      value = next === 'redrawn' ? 'redrawn' : 'classic';
      try { storage?.setItem(KEY, value); } catch {}
      return value;
    },
  };
}
let storage;
try { storage = globalThis.localStorage; } catch {}
export const mapStylePreference = createMapStylePreference(storage);
export function getMapStyle() {
  const redrawn = mapStylePreference.get() === 'redrawn';
  return {
    id: redrawn ? 'redrawn' : 'classic',
    sites: redrawn ? redrawnSites : classicSites,
    worldArtwork: redrawn ? WORLD_ARTWORK : '/assets/scenes/world-map-grand.webp',
    chapterArtwork: region => redrawn ? chapterMapArtwork(region) : region?.imageUrl,
    createCamera: redrawn ? redrawnCamera : classicCamera,
    mountLocators: redrawn ? redrawnLocators : classicLocators,
    cameraOptions: redrawn ? { artInCore: true, displayDetail: false } : {},
  };
}
export function syncMapStylePage(root, isMap) {
  const redrawn = isMap && mapStylePreference.get() === 'redrawn';
  root.dataset.mapStyle = redrawn ? 'redrawn' : 'classic';
  const stylesheet = document.getElementById('redrawn-map-style');
  if (stylesheet) stylesheet.media = redrawn ? 'all' : 'not all';
}
