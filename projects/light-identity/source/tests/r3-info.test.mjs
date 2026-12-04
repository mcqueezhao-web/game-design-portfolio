import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, startNight } from '../dist/src/core/engine.js';
import { rules } from '../dist/src/config/rules.js';

// R3：初始线索数做成"按夜配置"；n0 曲线（总纲 §11-4 / D31 批准）为 2/3/4/5/6。
test('R3 初始线索：n0 默认 2/3/4/5/6，可按夜覆盖', () => {
  assert.deepEqual([...rules.initialCluesByNight], [2, 3, 4, 5, 6], 'n0 曲线必须为 2/3/4/5/6');

  const base = newRun(7);
  assert.equal(base.board.filter(c => c.present && c.marked).length, 2, '第 1 夜 2 个');

  const saved = rules.initialCluesByNight;
  try {
    rules.initialCluesByNight = [6, 2, 2, 2, 2];
    const boosted = newRun(7);
    // 不相邻约束下，4×5 棋盘 + 11–13 人最多只能挑出 4 个互不相邻的实格；只要求"尽量多且互不相邻"。
    const boostedMarked = boosted.board.filter(c => c.present && c.marked);
    assert.ok(boostedMarked.length >= 2 && boostedMarked.length <= 6, '第 1 夜标记数应在 2–6 之间');
    for (const a of boostedMarked) for (const b of boostedMarked)
      if (a !== b) assert.ok(Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1, '初始线索必须两两不相邻');
    assert.ok(boosted.board.filter(c => c.marked).every(c => c.present), '只标记有人的格子');

    // 第 2 夜：首夜选中的人物已在持有区，把该夜走完后重新开局验证配置回落。
    const next = newRun(7);
    next.night = 1;
    startNight(next);
    assert.equal(next.board.filter(c => c.present && c.marked).length, 2, '第 2 夜应回到覆盖值 2');
  } finally {
    rules.initialCluesByNight = saved;
  }
});

test('R3 初始线索：公开的是数字本身（自身 + 八邻存活威胁）', async () => {
  const { clue } = await import('../dist/src/core/queries.js');
  const s = newRun(11);
  const marked = s.board.filter(c => c.marked);
  assert.ok(marked.length >= 2);
  for (const cell of marked) assert.equal(typeof clue(s, cell), 'number');
});
