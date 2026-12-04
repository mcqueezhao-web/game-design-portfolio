// v3 引擎（白模）契约测试：不变量 + 确定性
// 运行：npm test（先 build，再 node --test）
import test from 'node:test';
import assert from 'node:assert/strict';

import { createRun, legalActions, apply } from '../dist/src/core/v3/engine.js';
import { DECK_BAL, DECK_CYCLE, CARD_BY_ID } from '../dist/src/core/v3/content.js';
import { RUN } from '../dist/src/config/v3-params.js';
import { neighbors8 } from '../dist/src/core/v3/board.js';

function runToEnd(seed, deck = DECK_BAL, maxSteps = 6000) {
  const { state, ctx } = createRun(seed, deck);
  let steps = 0;
  while (state.phase !== 'finished' && steps++ < maxSteps) {
    const acts = legalActions(state);
    const pick = acts[steps % acts.length] ?? { kind: 'endClock' };
    apply(state, pick, ctx);
    assertClueInvariant(state);
  }
  return { state, steps };
}

function assertClueInvariant(state) {
  const { cells, cols, rows } = state;
  for (const cell of cells) {
    if (cell.state !== 'OCCUPIED') {
      assert.equal(cell.clue, null, `格子 ${cell.idx} 非实体却带数字`);
      continue;
    }
    const expected = neighbors8(cell.idx, cols, rows)
      .map((j) => cells[j])
      .filter((c) => c && c.state === 'OCCUPIED' && c.threat).length;
    assert.equal(cell.clue, expected, `格子 ${cell.idx} 数字错误：期望 ${expected} 实际 ${cell.clue}`);
  }
}

test('v3 · 开局：棋盘尺寸与隐藏身份', () => {
  const { state } = createRun(1, DECK_BAL);
  assert.equal(state.night, 1);
  assert.equal(state.cells.length, state.cols * state.rows);
  assert.equal(state.cols, 4);
  assert.equal(state.rows, 4);
  // 玩家端不得看到身份
  assert.ok(state.cells.every((c) => c.revealed === null));
  // 有实体的格子必须有公开颜色与数字
  for (const c of state.cells) {
    if (c.state === 'OCCUPIED') {
      assert.ok(c.color, '实体缺公开颜色');
      assert.equal(typeof c.clue, 'number');
    }
  }
});

test('v3 · 数字线索不变量：任意动作后都等于自身+八邻存活 Threat 数', () => {
  runToEnd(7);
});

test('v3 · slot 池：长度 = slotCount 且不随游戏变化（D27-6）', () => {
  const { state } = createRun(3, DECK_CYCLE);
  const n = state.slots.length;
  assert.ok(n > 0);
  const { state: done } = runToEnd(3, DECK_CYCLE);
  assert.equal(done.slots.length, n);
  assert.ok(done.slots.every((s) => s === 0 || s === 1 || s === 2));
});

test('v3 · 确定性：同种子同策略 = 同结果', () => {
  const a = runToEnd(11).state;
  const b = runToEnd(11).state;
  assert.equal(a.score, b.score);
  assert.equal(a.hp, b.hp);
  assert.equal(a.nightStats.length, b.nightStats.length);
  assert.deepEqual(a.nightStats.map((n) => n.leaked), b.nightStats.map((n) => n.leaked));
});

test('v3 · 一局必然收敛（不会卡死），且有结束事件', () => {
  const { state, steps } = runToEnd(5);
  assert.equal(state.phase, 'finished');
  assert.ok(steps < 6000, `步数过多：${steps}`);
  const finish = state.log.find((e) => e.type === 'RUN_FINISHED');
  assert.ok(finish, '缺少 RUN_FINISHED 事件');
});

test('v3 · 钟末弃光手牌（规则 R-04）', () => {
  const { state, ctx } = createRun(2, DECK_BAL);
  const handBefore = state.zones.hand.length;
  assert.ok(handBefore > 0, '开局应有手牌');
  const discardBefore = state.zones.discard.length;
  apply(state, { kind: 'endClock' }, ctx);
  if (state.phase === 'clock') {
    // 进入下一钟：上一钟手牌已进弃牌堆，新手牌 = 每钟抽牌数
    assert.ok(state.zones.discard.length >= discardBefore + handBefore, '手牌未弃入弃牌堆');
    assert.equal(state.zones.hand.length, 3);
  } else {
    assert.equal(state.zones.hand.length, 0);
  }
});

test('v3 · 生命与分数为整数，夜末统计完整', () => {
  const { state } = runToEnd(9);
  assert.ok(Number.isInteger(state.score));
  assert.ok(Number.isInteger(state.hp));
  assert.ok(state.nightStats.length >= 1);
  for (const n of state.nightStats) {
    assert.ok(n.removed >= 0 && n.leaked >= 0 && n.damage >= 0);
  }
});

test('v3 · UI 两段式：指定 uid 出牌（引擎只认这张，不会偷用同类第一张）', () => {
  const { state, ctx } = createRun(21, DECK_BAL);
  // 抽到手里出现"查验"牌为止
  let guard = 0;
  while (!state.zones.hand.some((c) => CARD_BY_ID.get(c.defId)?.kind === 'revealCell') && guard++ < 8) {
    apply(state, { kind: 'endClock' }, ctx);
    if (state.phase !== 'clock') break;
  }
  const card = state.zones.hand.find((c) => CARD_BY_ID.get(c.defId)?.kind === 'revealCell');
  assert.ok(card, '未能抽到查验牌');
  const target = state.cells.find((c) => c.state === 'OCCUPIED');
  assert.ok(target);
  const before = state.zones.hand.length;
  apply(state, { kind: 'check', target: target.idx, uid: card.uid }, ctx);
  assert.ok(!state.zones.hand.some((c) => c.uid === card.uid), '指定的那张牌没有被消耗');
  assert.ok(state.zones.hand.length < before);
});

test('v3 · 类型不匹配的 uid 被拒绝（防止 UI 传错牌）', () => {
  const { state, ctx } = createRun(22, DECK_BAL);
  const kill = state.zones.hand.find((c) => CARD_BY_ID.get(c.defId)?.kind === 'killBoard');
  const target = state.cells.find((c) => c.state === 'OCCUPIED');
  assert.ok(kill && target);
  const before = state.zones.hand.length;
  const events = apply(state, { kind: 'check', target: target.idx, uid: kill.uid }, ctx);
  assert.equal(state.zones.hand.length, before, '不匹配的 uid 不应该消耗任何牌');
  assert.equal(events.filter((e) => e.type === 'CARD_PLAYED').length, 0);
});

test('v3 · 数字可见性：开局只有 initialClues 个格子公开数字（旧版语义）', () => {
  const { state } = createRun(31, DECK_BAL);
  const marked = state.cells.filter((c) => c.marked);
  assert.equal(marked.length, RUN.initialClues, `初始线索数应为 ${RUN.initialClues}`);
  assert.ok(marked.every((c) => c.state === 'OCCUPIED'), '初始线索必须落在有实体的格子上');
  const hidden = state.cells.filter((c) => c.state === 'OCCUPIED' && !c.marked);
  assert.ok(hidden.length > 0, '应当存在未公开数字的格子');
});

test('v3 · 标记动作会公开该格数字（marked=true）', () => {
  const { state, ctx } = createRun(32, DECK_BAL);
  let guard = 0;
  while (!state.zones.hand.some((c) => CARD_BY_ID.get(c.defId)?.kind === 'markCell') && guard++ < 10) {
    apply(state, { kind: 'endClock' }, ctx);
    if (state.phase !== 'clock') break;
  }
  const card = state.zones.hand.find((c) => CARD_BY_ID.get(c.defId)?.kind === 'markCell');
  assert.ok(card, '未能抽到标记牌');
  const target = state.cells.find((c) => c.state === 'OCCUPIED' && !c.marked);
  assert.ok(target, '需要一个未标记目标');
  apply(state, { kind: 'mark', target: target.idx, uid: card.uid }, ctx);
  assert.equal(state.cells[target.idx].marked, true, '标记后数字应公开');
});

test('v3 · 新夜重置：起始线索重新随机，旧标记不继承', () => {
  const { state, ctx } = createRun(33, DECK_BAL);
  const firstMarked = state.cells.filter((c) => c.marked).length;
  for (let i = 0; i < RUN.roundsPerNight[0] && state.phase === 'clock'; i++) {
    apply(state, { kind: 'endClock' }, ctx);
  }
  assert.ok(state.night === 2 || state.phase === 'finished');
  if (state.night === 2) {
    assert.equal(state.cells.filter((c) => c.marked).length, firstMarked);
  }
});
