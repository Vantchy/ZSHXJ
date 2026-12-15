import { createPannableMap as redrawnCamera } from './map-styles/redrawn/map-viewport.js?v=river-fx-14';
import { mountActiveStoryLocators as redrawnLocators } from './map-styles/redrawn/story-location-marker.js';
import { WORLD_MAP_SITES as redrawnSites } from './map-styles/redrawn/world-map-sites.js';
import { WORLD_ARTWORK, chapterMapArtwork } from './map-styles/redrawn/map-artwork.js?v=river-fx-12';

/* 地图只保留重绘版：风格固定为 redrawn，不再有经典版与切换入口。
 * 导出名保持不变，app.js 的调用点无需改动。 */
export function createMapStylePreference() {
  return {
    get: () => 'redrawn',
    set: () => 'redrawn',
  };
}
export const mapStylePreference = createMapStylePreference();
export function getMapStyle() {
  return {
    id: 'redrawn',
    sites: redrawnSites,
    worldArtwork: WORLD_ARTWORK,
    chapterArtwork: region => chapterMapArtwork(region),
    createCamera: redrawnCamera,
    mountLocators: redrawnLocators,
    cameraOptions: { artInCore: true, displayDetail: false },
  };
}
export function syncMapStylePage(root, isMap) {
  root.dataset.mapStyle = isMap ? 'redrawn' : 'classic';
  const stylesheet = document.getElementById('redrawn-map-style');
  if (stylesheet) stylesheet.media = isMap ? 'all' : 'not all';
}
