/* 玩法数值与随机游走：原 binary-pulse.html 的无商店核心。 */
export function bitLength(value) { return Math.max(1, value.toString(2).length); }

export const TIME_CAP_MS = 15000;
export const WRONG_PENALTY_MS = 2000;
export function timeForRound(round) {
  if (round <= 1) return 10;
  if (round <= 10) return 5;
  if (round <= 20) return 4;
  return 3;
}
// 加秒按刚答对题目的位数：2 + 位数的一半向上取整（3–7 秒）。
export function bonusForTarget(target) {
  return 2 + Math.ceil(bitLength(target) / 2);
}

export function targetCeiling(round) {
  return round <= 20 ? Math.min(128, 7 + (round - 1) * 6) : Math.min(1023, 128 + (round - 20) * 24);
}

export function practiceTarget(progressTarget, previous, round, random = Math.random) {
  let target = round > 30 && random() < 0.25 ? Math.floor(random() * 65) : progressTarget;
  if (target === previous) target = target < 64 ? target + 1 : target - 1;
  return target;
}

export function randomTarget(previous, round = 1, random = Math.random) {
  // Start small, then use a positively biased random walk with occasional dips.
  // The expanding ceiling prevents early spikes; no modulo wrap at 1023.
  const stepRound = Math.max(1, Math.floor(round));
  const sample = () => Math.min(0.999999999, Math.max(0, random()));
  if (stepRound === 1 || previous < 0) return Math.floor(sample() * 8);
  const ceiling = targetCeiling(stepRound);
  const upLimit = Math.max(6, Math.floor(ceiling / 4));
  const downLimit = Math.max(4, Math.floor(ceiling / 6));
  const descend = previous > 0 && (sample() < 0.27 || previous >= ceiling);
  const step = descend ? -(1 + Math.floor(sample() * downLimit)) : 1 + Math.floor(sample() * upLimit);
  let result = Math.min(ceiling, Math.max(0, previous + step));
  if (result === previous) result = previous >= ceiling ? Math.max(0, previous - 1) : previous + 1;
  return result;
}

export function toggle(value, bit) {
  if (!Number.isInteger(bit) || bit < 0 || bit > 9) return value;
  return (value ^ (1 << bit)) & 1023;
}

export function averageSeconds(totalAnswerMs, solved) {
  return solved > 0 ? totalAnswerMs / solved / 1000 : null;
}

export const SAVE_KEY = 'zshxj.binary-game.v1';
export const TRANSITION_MS = 440;
const validCount = n => Number.isSafeInteger(n) && n >= 0;
export function parseRecords(raw) {
  try {
    const value = JSON.parse(raw);
    return {best: validCount(value?.best) ? value.best : 0,
      plays: validCount(value?.plays) ? value.plays : 0};
  } catch { return {best: 0, plays: 0}; }
}

export function createBinarySession({
  now = () => performance.now(), random = Math.random, storage = null,
} = {}) {
  let records = {best: 0, plays: 0};
  let storageOK = !!storage;
  let run = null;
  let state = 'home';

  function readRecords() {
    if (!storage) return records;
    try {
      const raw = storage.getItem(SAVE_KEY);
      if (storageOK) records = parseRecords(raw);
    } catch { storageOK = false; }
    return records;
  }
  function storeRun(score) {
    readRecords();
    const newRecord = score > records.best;
    records = {best: Math.max(records.best, score),
      plays: Math.min(Number.MAX_SAFE_INTEGER, records.plays + 1)};
    try {
      if (!storage) throw new Error('localStorage unavailable');
      storage.setItem(SAVE_KEY, JSON.stringify(records));
      storageOK = true;
    } catch { storageOK = false; }
    return newRecord;
  }
  const timeLeft = t => run ? Math.max(0, run.deadline - t) : 0;
  function nextRound(t) {
    run.round++;
    run.value = 0;
    run.progressTarget = randomTarget(run.progressTarget, run.round, random);
    run.target = practiceTarget(run.progressTarget, run.target, run.round, random);
    for (let i = 0; i < 8 && run.recent.includes(run.target); i++) {
      run.progressTarget = randomTarget(run.progressTarget, run.round, random);
      run.target = practiceTarget(run.progressTarget, run.target, run.round, random);
    }
    run.recent = [...run.recent, run.target].slice(-5);
    run.questionStartedAt = t;
    run.limit = timeLeft(t);
    run.transitionUntil = null;
    run.feedback = '';
    run.phase = 'playing';
  }
  function settle(reason) {
    if (state !== 'game') return false;
    state = 'over';
    run.phase = 'ended';
    run.reason = reason;
    run.transitionUntil = null;
    run.newRecord = storeRun(run.score);
    return true;
  }
  function tick(t = now()) {
    if (state !== 'game') return;
    // 超时优先于过题与手动结束；即使浏览器节流也不补回时间。
    if (timeLeft(t) <= 0) { settle('timeout'); return; }
    if (run.phase === 'transition' && t >= run.transitionUntil) nextRound(t);
  }
  function start() {
    tick();
    if (state === 'game') return false;
    readRecords();
    const t = now();
    run = {round: 0, value: 0, target: -1, progressTarget: -1, recent: [], score: 0,
      solved: 0, totalAnswerMs: 0, deadline: t + 10000, limit: 10000,
      questionStartedAt: t, transitionUntil: null, newRecord: false,
      feedback: '', phase: 'playing', reason: null};
    state = 'game';
    nextRound(t);
    return true;
  }
  function playable(t) {
    tick(t);
    return state === 'game' && run.phase === 'playing';
  }
  function flip(bit) {
    const t = now();
    if (!playable(t) || !Number.isInteger(bit) || bit < 0 || bit > 9) return false;
    run.value = toggle(run.value, bit);
    run.feedback = '';
    return true;
  }
  function clear() {
    if (!playable(now())) return false;
    run.value = 0;
    run.feedback = '';
    return true;
  }
  function submit() {
    const t = now();
    if (!playable(t)) return 'ignored';
    if (run.value !== run.target) {
      run.deadline -= WRONG_PENALTY_MS;
      run.limit = timeLeft(t);
      run.feedback = 'error';
      if (timeLeft(t) <= 0) settle('timeout');
      return 'error';
    }
    const gain = bitLength(run.target);
    const bonus = bonusForTarget(run.target);
    run.totalAnswerMs += Math.max(0, t - run.questionStartedAt);
    run.score += gain;
    run.solved++;
    run.deadline = Math.min(t + TIME_CAP_MS, run.deadline + bonus * 1000);
    run.limit = timeLeft(t);
    run.phase = 'transition';
    run.transitionUntil = t + TRANSITION_MS;
    run.feedback = 'correct';
    run.gain = gain;
    run.bonus = bonus;
    return 'correct';
  }
  function finish() {
    tick();
    return settle('manual');
  }
  function home() {
    tick();
    if (state === 'game') return false;
    run = null;
    state = 'home';
    readRecords();
    return true;
  }
  function snapshot() {
    const t = now();
    const left = state === 'game' ? timeLeft(t) : 0;
    return {state, records: {...records}, storageOK,
      run: run ? {...run, remainingMs: left,
        fraction: Math.max(0, Math.min(1, left / Math.max(1, run.limit))),
        average: averageSeconds(run.totalAnswerMs, run.solved)} : null};
  }
  function nextDelay() {
    if (state !== 'game') return null;
    const t = now();
    return Math.max(0, Math.min(50, timeLeft(t),
      run.transitionUntil === null ? Infinity : run.transitionUntil - t));
  }
  readRecords();
  return {start, flip, clear, submit, finish, home, tick, snapshot,
    nextDelay, readRecords};
}
