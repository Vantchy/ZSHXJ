/* Scene-transition router: keeps both transition versions and picks one
 * by the map-style preference (设置 · 地图风格).
 *   classic  -> transition.js       (穿云转场: ascend through clouds, descend)
 *   redrawn  -> transition-wash.js  (溶接过场: wash dissolve from the tap point)
 * The main-menu ascent (options.ascend) exists only in the classic
 * choreography, so it always uses the classic version in both styles. */
import { cloudDescend as classicDescend, primeSceneArt as classicPrime } from "./transition.js?v=glide-3";
import { cloudDescend as washDescend, primeSceneArt as washPrime } from "./transition-wash.js?v=wash-1";
import { mapStylePreference } from "./map-style.js?v=dual-c054-2";

const useWash = () => mapStylePreference.get() === "redrawn";

export function cloudDescend(swap, options = {}) {
  if (options && options.ascend) return classicDescend(swap, options);
  return useWash() ? washDescend(swap, options) : classicDescend(swap, options);
}

export function primeSceneArt(src) {
  return useWash() ? washPrime(src) : classicPrime(src);
}
