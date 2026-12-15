/*
 * ZSHXJ · 塞壬唱片配乐层
 *
 * 一个极小的双声道交叉淡入播放器：按"页面 / 房间"选择曲目，
 * 切场景时 1.6 秒淡出旧曲、淡入新曲，缺曲时回退到《起墨》。
 * 音频全部在本机 public/assets/audio/ 下，不请求任何外部域名
 * （server.py 的 CSP 也是 default-src 'self'）。
 *
 * 大地图刻意保留原来的 zshxj-background-score.mp3；
 * 其余场景使用塞壬唱片曲目，曲目元数据随目录保留。
 *
 * 对外只暴露 createStoryMusic()，由 story-sound.js 持有单例。
 */

const FADE_MS = 1600;
const DEFAULT_VOLUME = .3;
const FALLBACK_ID = 'qi-mo';

/* id, 初始增益, 曲名, 专辑, 作曲 —— 增益按 -20 dBFS 估算，避免响度跳变 */
const ROWS = [
  ['vantchy-world', .75, 'ZSHXJ Background Score', 'Vantchy/ZSHXJ', 'Vantchy', '/assets/audio/zshxj-background-score.mp3'],
  ['qi-mo', .34, '起墨', '画中人OST', 'Adam Gubman'],
  ['yan-yi-shi-ge', .35, '湮佚诗歌', '照我以火OST', 'PMP音乐 / Sandro Friedrich'],
  ['jing-shu-chun-shan', .36, '敬属春山', '将进酒OST', 'Sterling Maffe'],
  ['ke-zui-jiu', .42, '客醉久', '将进酒OST', 'Robert Wolf'],
  ['pan-huan-qian-gu', .60, '盘桓千古', '岁的界园志异OST', '曾怡'],
  ['chun-fen', .95, '春分', '春分OST', '塞壬唱片-MSR'],
  ['ci-sui-xing', .41, '辞岁行', '辞岁行OST', '曾怡'],
  ['jing-zhe-shi', .30, '惊蛰时', '惊蛰时', '塞壬唱片-MSR'],
  ['epilogue', .53, 'Epilogue', 'Epilogue', '塞壬唱片-MSR'],
  ['chun-qin', .38, '春弦', '春弦', '横山克'],
  ['xie-yang-su-mu', .40, '斜阳肃穆', '尘影余音OST', '塞壬唱片-MSR'],
  ['te-li-meng-de-tian-kong', .39, '特里蒙的天空', '孤星OST', '塞壬唱片-MSR'],
  ['storyteller', .74, 'Storyteller', '巴别塔OST', '塞壬唱片-MSR'],
  ['drifting-blossom', .35, 'Drifting Blossom', '火山旅梦OST', '塞壬唱片-MSR'],
  ['adeles-dream', .41, "Adele's Dream", '火山旅梦OST', '塞壬唱片-MSR'],
  ['ting-zhi-zhi-di', .37, '停滞之地', '风雪过境OST', '塞壬唱片-MSR'],
  ['guang-ying', .67, '光影', '尘影余音OST', '塞壬唱片-MSR'],
  ['ad-astra', .38, 'Ad astra', '孤星OST', '塞壬唱片-MSR'],
  ['guan-xin', .33, '观心', '观心', '塞壬唱片-MSR'],
  ['sui-ling-man-bu', .59, '岁陵漫步', '岁的界园志异OST', 'Mong Tong'],
  ['ji-rang-ge', .43, '击壤歌', '怀黍离OST', '颜沐宸Ace'],
  ['xiang-feng-shi-yu', .33, '祥风时雨', '怀黍离OST', 'Salty Salt / Elvin Shen'],
  ['fu-da-huang', .31, '赴大荒', '怀黍离OST', 'Kirara Magic'],
  ['qiao-zhu-ba-fang', .23, '巧筑八方', '岁的界园志异OST', 'KH'],
  ['sui-shi-qi-xiang', .64, '岁识气象', '岁的界园志异OST', 'Mong Tong'],
  ['shou-ju-wei-yi', .26, '守矩为义', '岁的界园志异OST', 'Steven Grove'],
  ['can-juan', .38, '残卷', '岁的界园志异OST', '曾怡'],
  ['jiang-jin-jiu', .29, '将进酒', '将进酒', 'THE EITHER'],
  ['du-xian-bei', .36, '独衔杯', '将进酒OST', 'Robert Wolf'],
  ['du-guan-shan', .28, '度关山', '登临意OST', 'Adam Gubman'],
  ['fang-gu-cheng', .84, '访孤城', '登临意OST', 'Adam Gubman'],
  ['tian-bu-yu', .28, '天不予', '岁的界园志异OST', 'QIU'],
  ['xu-cang-mang', .29, '叙苍茫', '岁的界园志异OST', 'Steven Grove'],
  ['po-hui', .36, '破晦', '岁的界园志异OST', 'Marti Noguer'],
  ['xiao-yao-nan', .55, '逍遥难', '岁的界园志异OST', 'Mong Tong'],
  ['qing-ping-yue', .38, '清平乐', '清平乐', 'Matthew Carl Earl'],
  ['ding-feng-bo', .30, '定风波', '定风波', 'Adam Gubman'],
  ['deng-lin-yi', .28, '登临意', '登临意OST', 'Adam Gubman'],
  ['shan-shui-jin-jin', .41, '山水烬尽', '画中人OST', 'Adam Gubman'],
  ['yang-guan-yi-yuan', .73, '阳关已远', '辞岁行OST', '刘颖 / Hsh'],
  ['jin-xi-he-xi', .42, '今夕何夕', '画中人OST', 'Adam Gubman'],
  ['zi-you-qian-kun', .67, '自有乾坤', '岁的界园志异OST', 'Mong Tong'],
  ['ri-nuan-yue-han', .39, '日暖月寒', '辞岁行OST', 'BaoUner'],
  ['xiang-jian-huan', .24, '相见欢', '相见欢OST', 'MeLo_绿萝组'],
  ['tian-xia-yi-bai', .30, '天下一白', '相见欢OST', 'BaoUner'],
  ['yue-ming-ren-jian', .25, '月明人间', '月明人间', '塞壬唱片-MSR'],
  ['lai-zhe-ke-zhui', .29, '来者可追', '辞岁行OST', '乃工 Milkman@WS Music / 醒耳音乐'],
  ['yi-nan-ping', .36, '意难平', '岁的界园志异OST', '刘颖 / 张振坤'],
  ['wan-liu-yun', .24, '挽流云', '登临意OST', 'Adam Gubman'],
  ['zui-fei-chen', .28, '醉飞尘', '醉飞尘', 'Adam Gubman'],
  ['chun-lan', .39, '春岚', '春岚', 'Obadiah Brown-Beach / Matthew Carl Earl'],
];

const TRACKS = Object.freeze(Object.fromEntries(ROWS.map(([id, gain, title, album, artist, file]) => [
  id, Object.freeze({ id, gain, title, album, artist, file: file || `/assets/audio/siren/${id}.mp3` }),
])));

/* 页面级：大地图保留原曲，其余 7 页各配一首塞壬曲目（零重复） */
const PAGES = Object.freeze({
  landing: 'qi-mo',
  auth: 'chun-lan',
  home: 'xiang-jian-huan',
  'map-world': 'vantchy-world',
  'map-region': 'sui-shi-qi-xiang',
  level: 'storyteller',
  scores: 'ci-sui-xing',
  leaderboard: 'lai-zhe-ke-zhui',
});

/* 房间级：33 个 data-visual-location 一一对应 */
const ROOMS = Object.freeze({
  'gate-road': 'ad-astra',

  'mengjin-jade-courtyard': 'jing-shu-chun-shan',
  'mengjin-diviner-residence': 'guan-xin',
  'mengjin-school-courtyard': 'qing-ping-yue',

  'taosi-old-academy': 'yan-yi-shi-ge',
  'taosi-old-academy-return': 'ting-zhi-zhi-di',
  'taosi-old-academy-night': 'xiao-yao-nan',

  'yanwei-riverside-day': 'chun-qin',
  'yanwei-riverside-night': 'te-li-meng-de-tian-kong',

  'yangcheng-valley-deception': 'du-guan-shan',
  'yangcheng-camp-assault': 'ding-feng-bo',
  'yangcheng-camp-supply': 'fu-da-huang',
  'yangcheng-valley-bivouac': 'pan-huan-qian-gu',
  'yangcheng-watch-night': 'jing-zhe-shi',
  'yangcheng-camp-seal': 'shou-ju-wei-yi',

  'yin-zhongcun-tent': 'zi-you-qian-kun',
  'yin-zhenxun-road': 'po-hui',
  'yin-jingbo-meeting': 'deng-lin-yi',
  'yin-jingbo-accounts': 'guang-ying',
  'yin-jingbo-peach-dusk': 'xie-yang-su-mu',
  'yin-jingbo-peach-night': 'adeles-dream',
  'yin-jingbo-peach-cla': 'jin-xi-he-xi',
  'yin-jingbo-peach-vow': 'ke-zui-jiu',
  'yin-jingbo-peach-wait': 'yang-guan-yi-yuan',
  'yin-zhenxun-hq-exam': 'fang-gu-cheng',
  'yin-zhenxun-hq-war': 'shan-shui-jin-jin',
  'yin-zhenxun-hq-insight': 'yi-nan-ping',
  'yin-zhenxun-hq-death': 'epilogue',

  'mao-jingbo-peach-return': 'drifting-blossom',
  'mao-courtyard-day': 'xiang-feng-shi-yu',
  'mao-study-day': 'ji-rang-ge',
  'mao-ferry-dusk': 'ri-nuan-yue-han',
  'mao-study-night': 'can-juan',
});

const FAMILY = Object.freeze([
  ['mengjin-', 'ji-rang-ge'],
  ['taosi-', 'can-juan'],
  ['yanwei-', 'can-juan'],
  ['yangcheng-', 'du-guan-shan'],
  ['yin-', 'jiang-jin-jiu'],
  ['mao-', 'xiang-feng-shi-yu'],
]);

function resolveTrack(family, locationId) {
  if (!family) return null;
  if (family === 'room') {
    const location = String(locationId || '');
    if (ROOMS[location]) return ROOMS[location];
    for (const [prefix, id] of FAMILY) if (location.startsWith(prefix)) return id;
    return 'can-juan';
  }
  return PAGES[family] ?? null;
}

export function createStoryMusic() {
  let enabled = true;
  let started = false;
  let destroyed = false;
  let volume = DEFAULT_VOLUME;
  let desired = null;
  let active = null;
  let warned = false;

  const channels = [0, 1].map(() => {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.setAttribute('aria-hidden', 'true');
    audio.playsInline = true;
    return { audio, id: null, factor: 0, timer: null };
  });

  function trackOf(channel) {
    return channel.id ? TRACKS[channel.id] : null;
  }

  function applyVolume(channel) {
    const track = trackOf(channel);
    if (!track) { channel.audio.volume = 0; return; }
    const value = track.gain * volume * channel.factor;
    channel.audio.volume = Math.max(0, Math.min(1, value));
  }

  function stopTimer(channel) {
    if (channel.timer !== null) { clearInterval(channel.timer); channel.timer = null; }
  }

  function fadeTo(channel, target, duration, done) {
    stopTimer(channel);
    const from = channel.factor;
    const start = performance.now();
    channel.timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration);
      channel.factor = from + (target - from) * t;
      applyVolume(channel);
      if (t >= 1) {
        stopTimer(channel);
        channel.factor = target;
        applyVolume(channel);
        if (done) done();
      }
    }, 40);
  }

  function other(channel) {
    return channels.find(item => item !== channel) || channels[0];
  }

  function playChannel(channel, id) {
    const track = TRACKS[id];
    if (!track) return;
    channel.id = id;
    channel.factor = 0;
    channel.audio.src = track.file;
    channel.audio.currentTime = 0;
    applyVolume(channel);
    const promise = channel.audio.play();
    if (promise) promise.catch(error => {
      if (active !== channel || channel.id !== id || destroyed ||
          error?.name === 'NotAllowedError' || error?.name === 'AbortError') return;
      if (!warned) {
        warned = true;
        console.warn('[ZSHXJ] 配乐暂不可用，回退到《起墨》:', error);
      }
      if (id !== FALLBACK_ID) switchTo(FALLBACK_ID, true);
    });
  }

  function switchTo(id, force = false) {
    if (destroyed) return;
    if (id === desired && !force) return;
    desired = id;
    if (!enabled || !started || document.hidden) return;
    if (active && active.id === id) return;

    const previous = active;
    const next = previous ? other(previous) : channels[0];

    if (previous) {
      fadeTo(previous, 0, FADE_MS, () => {
        previous.audio.pause();
        previous.id = null;
      });
    }

    playChannel(next, id);
    fadeTo(next, 1, FADE_MS);
    active = next;
  }

  function resume() {
    if (!desired || !enabled || !started || document.hidden) return;
    if (active?.id !== desired) {
      switchTo(desired, true);
      return;
    }
    if (active.audio.paused) {
      void active.audio.play().catch(() => {});
      fadeTo(active, 1, 400);
    }
  }

  function onVisibility() {
    if (document.hidden) {
      for (const channel of channels) {
        stopTimer(channel);
        channel.audio.pause();
        if (channel !== active) {
          channel.factor = 0;
          channel.id = null;
          applyVolume(channel);
        }
      }
    } else {
      resume();
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  return {
    start() {
      if (destroyed) return;
      started = true;
      resume();
    },
    scene(descriptor = {}) {
      const id = resolveTrack(descriptor.family, descriptor.locationId);
      if (!id) return;
      switchTo(id);
    },
    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) {
        for (const channel of channels) {
          stopTimer(channel);
          channel.factor = 0;
          applyVolume(channel);
          channel.audio.pause();
        }
      } else {
        resume();
      }
    },
    setVolume(value) {
      const next = Number(value);
      if (!Number.isFinite(next)) return;
      volume = Math.max(0, Math.min(1, next));
      for (const channel of channels) applyVolume(channel);
    },
    stop() {
      destroyed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      for (const channel of channels) {
        stopTimer(channel);
        channel.audio.pause();
        channel.audio.removeAttribute('src');
      }
    },
    current() { return desired; },
    title() { return desired ? TRACKS[desired]?.title || '' : ''; },
  };
}

export { TRACKS, ROOMS, PAGES, resolveTrack };
