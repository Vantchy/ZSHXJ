import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {TRACKS, ROOMS, PAGES, resolveTrack, createStoryMusic} from '../public/story-music.js';

const pages = {
  landing:'qi-mo', auth:'chun-lan', home:'xiang-jian-huan',
  'map-world':'vantchy-world', 'map-region':'sui-shi-qi-xiang',
  level:'storyteller', scores:'ci-sui-xing', leaderboard:'lai-zhe-ke-zhui',
};
assert.deepEqual(PAGES, pages);
for (const [family, track] of Object.entries(pages)) assert.equal(resolveTrack(family), track);
assert.equal(TRACKS[resolveTrack('map-world')].file, '/assets/audio/zshxj-background-score.mp3');
const yinRooms = {
  'yin-zhongcun-tent':'zi-you-qian-kun', 'yin-zhenxun-road':'po-hui',
  'yin-jingbo-meeting':'deng-lin-yi', 'yin-jingbo-accounts':'guang-ying',
  'yin-jingbo-peach-dusk':'xie-yang-su-mu', 'yin-jingbo-peach-night':'adeles-dream',
  'yin-jingbo-peach-cla':'jin-xi-he-xi', 'yin-jingbo-peach-vow':'ke-zui-jiu',
  'yin-jingbo-peach-wait':'yang-guan-yi-yuan', 'yin-zhenxun-hq-exam':'fang-gu-cheng',
  'yin-zhenxun-hq-war':'shan-shui-jin-jin', 'yin-zhenxun-hq-insight':'yi-nan-ping',
  'yin-zhenxun-hq-death':'epilogue',
};
assert.deepEqual(Object.fromEntries(Object.entries(ROOMS).filter(([id]) => id.startsWith('yin-'))), yinRooms);
for (const [locationId, track] of Object.entries(yinRooms)) {
  assert.equal(resolveTrack('room', locationId), track);
}
assert.equal(resolveTrack('room', 'yin-future'), 'jiang-jin-jiu');
assert.equal(resolveTrack('room', 'future'), 'can-juan');
assert.equal(resolveTrack('shop'), null);
const allAssigned = [...Object.values(PAGES), ...Object.values(ROOMS)];
assert.equal(new Set(allAssigned).size, allAssigned.length, '页面与房间曲目不应重复');
for (const track of Object.values(TRACKS)) {
  assert.ok(existsSync(new URL(`../public${track.file}`, import.meta.url)), track.file);
}

const plays = [];
globalThis.document = new EventTarget();
document.hidden = false;
globalThis.Audio = class {
  paused = true;
  setAttribute() {}
  removeAttribute() {}
  pause() { this.paused = true; }
  async play() {
    plays.push(this.src);
    if (this.src === TRACKS.storyteller.file) throw new Error('mock missing MP3');
    this.paused = false;
  }
};
const music = createStoryMusic();
const warn = console.warn;
const warnings = [];
try {
  console.warn = (...args) => warnings.push(args);
  music.scene({family:'level'});
  music.start();
  await Promise.resolve();
  assert.equal(music.current(), 'qi-mo');
  assert.deepEqual(plays, [TRACKS.storyteller.file, TRACKS['qi-mo'].file]);
  assert.equal(warnings.length, 1);
  music.scene({family:'settings'});
  assert.equal(music.current(), 'qi-mo');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  music.scene({family:'map-world'});
  assert.equal(plays.length, 2);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(plays.at(-1), TRACKS['vantchy-world'].file);
} finally {
  console.warn = warn;
  music.stop();
}
console.log('配乐冒烟测试通过：8 个页面、寅线 13 房、原曲、音频文件和缺曲回退');
