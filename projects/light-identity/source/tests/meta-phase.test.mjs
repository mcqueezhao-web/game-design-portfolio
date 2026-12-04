import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyMeta, loadMeta, saveMeta, ratingFor, isDifficultyUnlocked, applyRunResult } from '../dist/src/core/meta.js';
import { newRun, setCatalog, dispatch } from '../dist/src/core/engine.js';

test('meta：空账户与存取（内存桩）', () => {
  const m = emptyMeta();
  assert.equal(m.stars, 0);
  assert.deepEqual(m.unlockedDifficulties, ['n0']);
  saveMeta(m, true);
  const l = loadMeta(true);
  assert.equal(l.stars, 0);
  assert.deepEqual(l.unlockedDifficulties, ['n0']);
});

test('ratingFor：C/B/A/S 与五夜全清', () => {
  assert.equal(ratingFor(3, false), 'C');
  assert.equal(ratingFor(4, false), 'B');
  assert.equal(ratingFor(5, false), 'A');
  assert.equal(ratingFor(5, true), 'S');
  assert.equal(ratingFor(2, false), null);
});

test('isDifficultyUnlocked：星级门槛', () => {
  const m = emptyMeta();
  assert.ok(isDifficultyUnlocked(m, 'n0'));
  assert.ok(!isDifficultyUnlocked(m, 'n1'));
  m.stars = 8;
  assert.ok(isDifficultyUnlocked({ ...m, unlockedDifficulties: ['n0', 'n1'] }, 'n1'));
  m.stars = 15;
  assert.ok(isDifficultyUnlocked({ ...m, unlockedDifficulties: ['n0', 'n1', 'n2'] }, 'n2'));
});

test('applyRunResult：失败局不计星/评级，胜场与解锁推进', () => {
  let m = emptyMeta();
  m = applyRunResult(m, { completedNight: 3, allClear: false, score: 100, won: false, roles: ['assassin'], relics: [], endings: [], talentIds: [] });
  assert.equal(m.stars, 0);
  assert.equal(m.bestRating, null);
  assert.equal(m.runs, 1);
  assert.equal(m.wins, 0);
  assert.ok(m.codex.roles.includes('assassin'));
  m = applyRunResult(m, { completedNight: 5, allClear: true, score: 900, won: true, roles: ['sheriff'], relics: ['bloodMark'], endings: ['黎明守卫'], talentIds: [] });
  assert.equal(m.stars, 5);
  assert.equal(m.bestRating, 'S');
  assert.equal(m.wins, 1);
  assert.ok(m.codex.endings.includes('黎明守卫'));
  assert.ok(!m.unlockedDifficulties.includes('n1')); // 5 星 < 8
  m = applyRunResult(m, { completedNight: 5, allClear: false, score: 800, won: true, roles: [], relics: [], endings: [], talentIds: [] });
  assert.equal(m.stars, 8);
  assert.equal(m.bestRating, 'S');
  assert.equal(m.wins, 2);
  assert.ok(m.unlockedDifficulties.includes('n1')); // 8 星 ≥ 8
});

test('meta 保存到内存后能读回（隔离）', () => {
  saveMeta({ ...emptyMeta(), stars: 7 }, true);
  assert.equal(loadMeta(true).stars, 7);
  saveMeta(emptyMeta(), true); // 复位
});

test('引擎接线：难度 n1 生效（威胁+1、线索-1、生命6）', () => {
  setCatalog('r6');
  const s = newRun(7, ['base'], false, undefined, { talents: [], difficulty: 'n1' });
  assert.equal(s.health, 6);
  assert.equal(s.maxHealth, 6);
  assert.equal(s.maxRounds, 6); // 钟声不再缩短（§15.2：难度走信息轴）
  // N1 威胁区间 2–3 → 3–4
  const diag = s.diagnostics?.[0];
  assert.ok(diag);
  assert.ok(diag.threatTarget >= 3 && diag.threatTarget <= 4, `threatTarget=${diag.threatTarget}`);
  // 初始线索 2 - 1 = 1
  const marked = s.board.filter(c => c.present && c.marked).length;
  assert.ok(marked <= 1, `marked=${marked}`);
});

test('引擎接线：天赋眼线+老练警长生效（生命7、初始线索+1）', () => {
  setCatalog('r6');
  const s = newRun(7, ['base'], false, undefined, { talents: ['eye', 'veteran'], difficulty: 'n0' });
  assert.equal(s.health, 7);
  assert.equal(s.maxHealth, 7);
  const marked = s.board.filter(c => c.present && c.marked).length;
  assert.equal(marked, 3); // n0 第一夜 2 + eye 1
});

test('引擎接线：P5 终局评级（通关 A / 全清 S / 天赋 prestige 加成）', () => {
  setCatalog('r6');
  const mk = (talents, allClearNights) => {
    const s = newRun(7, ['base'], false, undefined, { talents, difficulty: 'n0' });
    s.night = 4; // 打完五夜
    s.phase = { kind: 'result' };
    s.lastResult = { night: 5, score: 0, target: null, passed: true, lines: [], expelled: [] };
    s.allClearNights = allClearNights;
    s.totalThreats = 25; s.totalHandled = 20;
    const r = dispatch(s, { type: 'continue' });
    return r.state;
  };
  assert.equal(mk([], 5).finalRating, 'S');
  assert.equal(mk([], 3).finalRating, 'A');
  assert.equal(mk(['prestige'], 3).finalRating, 'A'); // 加成不改变 A（评级阈值已在 ratingFor 处理）
});

test('引擎接线：P5 结局（全清=黎明守卫 / 通关=长夜终尽）', () => {
  setCatalog('r6');
  const mk = (allClearNights) => {
    const s = newRun(7, ['base'], false, undefined, { talents: [], difficulty: 'n0' });
    s.night = 4; s.phase = { kind: 'result' };
    s.lastResult = { night: 5, score: 0, target: null, passed: true, lines: [], expelled: [] };
    s.allClearNights = allClearNights;
    return dispatch(s, { type: 'continue' }).state;
  };
  assert.equal(mk(5).finalEnding, 'ending_clear');
  assert.equal(mk(2).finalEnding, 'ending_survive');
});
