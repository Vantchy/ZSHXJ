/**
 * 总图地点坐标在同一核心画幅中归一化，与原画地标对齐。
 * 地名不附带章节编号：城池可在不同时期反复访问。
 * 保留地点 ID 和章节入口，坐标随大地图画稿测量。
 */
export const WORLD_MAP_SITES = Object.freeze([
  { id: 'qiangfang', label: '羌方', x: 0.12, y: 0.21 },
  { id: 'qizhou', label: '岐周', x: 0.14, y: 0.36 },
  { id: 'fenghao', label: '丰镐', x: 0.19, y: 0.47 },
  { id: 'gan', label: '甘', x: 0.22, y: 0.57 },
  { id: 'lishan', label: '骊山', x: 0.2374, y: 0.6610 },
  { id: 'guirui', label: '妫汭', x: 0.3433, y: 0.6100 },
  { id: 'taiyuan', label: '太原', x: 0.55, y: 0.12 },
  { id: 'zhongcun', label: '钟村', x: 0.66, y: 0.19 },
  { id: 'yi', label: '彘', x: 0.58, y: 0.27 },
  { id: 'jin', label: '晋', x: 0.59, y: 0.34 },
  { id: 'taosi', label: '陶寺', x: 0.5299, y: 0.4049 },
  { id: 'xilu', label: '西麓山居', x: 0.4557, y: 0.3454 },
  { id: 'xiwubi', label: '西吴壁', x: 0.5754, y: 0.5027 },
  { id: 'sibei', label: '寺北', x: 0.55, y: 0.57 },
  { id: 'mingtiao', label: '鸣条', x: 0.4647, y: 0.6111 },
  { id: 'xingong', label: '新宫', x: 0.82, y: 0.08 },
  { id: 'linzi', label: '临淄', x: 0.92, y: 0.43 },
  { id: 'qufu', label: '曲阜', x: 0.9510, y: 0.5186 },
  { id: 'yin', label: '殷', x: 0.7494, y: 0.5239 },
  { id: 'chaoge', label: '朝歌', x: 0.81, y: 0.61 },
  { id: 'muye', label: '牧野', x: 0.8433, y: 0.6536 },
  { id: 'bo', label: '亳', x: 0.9097, y: 0.7545 },
  { id: 'jingbo', label: '景亳', x: 0.9516, y: 0.8406 },
  { id: 'yanshishangcheng', label: '偃师商城', x: 0.8696, y: 0.8831 },
  { id: 'yangcheng', label: '阳城', x: 0.7201, y: 0.8980 },
  { id: 'luoyi', label: '洛邑', x: 0.7028, y: 0.7588 },
  { id: 'mengjin', label: '孟津', x: 0.5042, y: 0.7556 },
  { id: 'zhenxun', label: '斟鄩', x: 0.5383, y: 0.8597 },
]).map((site) => Object.freeze(site));

export const WORLD_MAP_INITIAL_FOCUS = Object.freeze({ x: 0.62, y: 0.56 });
/** Exact core bounds within the world-map-grand.png transition canvas. */
export const WORLD_MAP_IMAGE_SIZE = Object.freeze({width:2816,height:1584});
export const WORLD_MAP_DRAG_BOUNDS = Object.freeze({
  x:384,y:216,width:2048,height:1152,
});
/** Turn a marker in the original artwork into a CSS transform origin. */
export function worldMapTransformOrigin(site) {
  const {width,height}=WORLD_MAP_IMAGE_SIZE;
  const box=WORLD_MAP_DRAG_BOUNDS;
  return `${((box.x + site.x * box.width) / width) * 100}% ` +
    `${((box.y + site.y * box.height) / height) * 100}%`;
}
