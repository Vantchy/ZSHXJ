// The new paintings use the fixed camera and level coordinates from the original maps.
export const WORLD_ARTWORK = '/assets/scenes/map-style-c054/world-native-river-clean.webp';
const chapterArt = Object.freeze({
  bo: '/assets/scenes/map-style-c054/bo-native.webp',
  chaoge: '/assets/scenes/map-style-c054/chaoge-native.webp',
  fenghao: '/assets/scenes/map-style-c054/fenghao-native.webp',
  gan: '/assets/scenes/map-style-c054/gan-native.webp',
  guirui: '/assets/scenes/map-style-c054/guirui-native.webp',
  jin: '/assets/scenes/map-style-c054/jin-native.webp',
  jingbo: '/assets/scenes/map-style-c054/jingbo-native.webp',
  linzi: '/assets/scenes/map-style-c054/linzi-native.webp',
  lishan: '/assets/scenes/map-style-c054/lishan-native.webp',
  luoyi: '/assets/scenes/map-style-c054/luoyi-native.webp',
  mengjin: '/assets/scenes/map-style-c054/mengjin-native.webp',
  mingtiao: '/assets/scenes/map-style-c054/mingtiao-native.webp',
  muye: '/assets/scenes/map-style-c054/muye-native.webp',
  qiangfang: '/assets/scenes/map-style-c054/qiangfang-native.webp',
  qizhou: '/assets/scenes/map-style-c054/qizhou-native.webp',
  qufu: '/assets/scenes/map-style-c054/qufu-native.webp',
  sibei: '/assets/scenes/map-style-c054/sibei-native.webp',
  taiyuan: '/assets/scenes/map-style-c054/taiyuan-native.webp',
  taosi: '/assets/scenes/map-style-c054/taosi-native.webp',
  xilu: '/assets/scenes/map-style-c054/xilu-native.webp',
  xingong: '/assets/scenes/map-style-c054/xingong-native.webp',
  xiwubi: '/assets/scenes/map-style-c054/xiwubi-native.webp',
  yangcheng: '/assets/scenes/map-style-c054/yangcheng-native.webp',
  yanshishangcheng: '/assets/scenes/map-style-c054/yanshishangcheng-native.webp',
  yi: '/assets/scenes/map-style-c054/yi-native.webp',
  yin: '/assets/scenes/map-style-c054/yin-native.webp',
  zhenxun: '/assets/scenes/map-style-c054/zhenxun-native.webp',
  zhongcun: '/assets/scenes/map-style-c054/zhongcun-native.webp',
});

export function hasNativeMapArtwork(source) {
  return typeof source === 'string' && source.startsWith('/assets/scenes/map-style-c054/') && source.endsWith('-native.webp');
}

export function chapterMapArtwork(region) {
  return region ? chapterArt[region.id] ?? region.imageUrl : undefined;
}
