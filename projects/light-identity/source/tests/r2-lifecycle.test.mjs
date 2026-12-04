import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch, addCard } from '../dist/src/core/engine.js';
import { people, cardDefinitions, startingDeck } from '../dist/src/content/cards.js';
import { rules } from '../dist/src/config/rules.js';
import { lifecycleRules, deckModel } from '../dist/src/config/lifecycle.js';
import { buildSlotModel, assertSlotModel, activeRecord } from '../dist/src/core/slots.js';
import { fixture, act, drain, discard, play } from './helpers.mjs';

function playTargeting(s, cardId) {
  const card = s.hand.find(id => s.cards[id] && s.cards[id].definitionId === cardId);
  return act(s, { type: 'play', cardId: card });
}

test('R2 驱逐棋盘人物不再升级（D23 成长只走驱逐牌库）', () => {
  let s = fixture(['speaker']);
  const threatCells = s.board.filter(c => c.present).slice(0, 2);
  for (const cell of threatCells) { cell.identity = 'threat'; cell.known = 'threat'; }
  const ids = threatCells.map(c => c.personId);
  s = play(s, 'speaker', threatCells[0].id);
  s = drain(s);
  assert.equal(s.history[ids[0]].dead, false, '驱逐不是击杀，不应永久死亡');
  assert.ok(s.history[ids[0]].exits >= 1);
  assert.equal(s.history[ids[0]].nextStage, 1, '棋盘驱逐不升级');
});

test('R2 保护棋盘威胁：夜末离场但不升级（旧版此处会升到 R1）', () => {
  let s = fixture(['patrol']);
  const id = s.board[0].personId;
  s.board[0].identity = 'threat'; s.board[0].known = 'threat';
  s = play(s, 'patrol', s.board[0].id);
  s = discard(act(s, { type: 'endNight' }));
  assert.equal(s.phase.kind, 'result');
  assert.equal(s.history[id].nextStage, 1, 'D23：保护离场不升级');
  const line = s.lastResult.lines.find(l => l.label === '保护结算');
  assert.equal(line.amount, rules.score.protectThreat);
});

test('R2 招募安全：不升级', () => {
  let s = fixture(['councillor']);
  const id = s.board[0].personId;
  s.board[0].stage = 2;
  s = play(s, 'councillor', s.board[0].id);
  assert.equal(s.history[id].nextStage, 1);
});

test('R2 驱逐手牌 = 驱逐牌库，模板 +1 阶且封顶 R2', () => {
  let s = fixture(['banker']);
  const victim = addCard(s, 'elder', people.find(p => p.cardId === 'elder').id);
  s.hand.push(victim);
  const personId = s.cards[victim].personId;
  assert.equal(s.history[personId].nextStage, 1);
  s = playTargeting(s, 'banker');
  s = act(s, { type: 'target', targetId: victim });
  s = drain(s);
  assert.equal(s.history[personId].nextStage, 2, '驱逐牌库中的真副本 → 该牌模板 +1 阶');
  assert.ok(s.log.some(entry => entry.includes('回归阶段提升至2')));
});

test('R2 驱逐抽牌堆的牌不升级（只有手牌/弃牌堆算牌库）', () => {
  let s = fixture(['officer']);
  const victim = addCard(s, 'elder', people.find(p => p.cardId === 'elder').id);
  s.draw.push(victim);
  const personId = s.cards[victim].personId;
  s = playTargeting(s, 'officer');
  s = act(s, { type: 'target', targetId: victim });
  s = drain(s);
  assert.equal(s.history[personId].nextStage, 1, '抽牌堆不算牌库，不升级');
});

test('R2 击杀：本局锁定该模板，且阶段退回 Base', () => {
  let s = fixture(['hunter']);
  const id = s.board[0].personId;
  s.history[id].stage = 3; s.history[id].nextStage = 3;
  s.board[0].identity = 'threat';
  s = play(s, 'hunter', s.board[0].id);
  assert.equal(s.history[id].dead, true);
  assert.equal(s.history[id].stage, 1, 'D22：同名牌退回 Base');
  assert.equal(s.history[id].nextStage, 1);
});

test('R2 slot/record 模型：52 slot、156 记录、每 slot 恰一条有效记录', () => {
  // 现状：旧牌表里 52 人物各 1 份，起手 5 张是独立卡牌（不在 52 人之内），
  // 所以暂时没有"起手专属模板"，可构造记录 = 52*3 = 156。
  // R5 接入稀有度 26/18/8 → 122 slot、356 记录；起手 5 人并入后 = 122*3-10 = 356。
  const templates = people.map(p => ({ id: p.cardId, copies: rules.copiesPerProfession }));
  const model = buildSlotModel({ templates, starterTemplateIds: [] });
  assert.equal(model.slots.length, 52);
  assert.equal(model.records.length, 52 * deckModel.stageRecordsPerSlot);
  assert.equal(model.constructible.length, 156);
  assertSlotModel(model);
  const slot = model.slots[0];
  assert.equal(model.constructible.filter(r => r.slotId === slot.id).length, 3);
  assert.equal(activeRecord(model, slot.id, 9).stage, deckModel.stageRecordsPerSlot, '阶段封顶 R2');
  // 起手专属模板只开放 Base：52 slot 中若 5 个是起手 → 156-10 = 146
  const withStarters = buildSlotModel({ templates, starterTemplateIds: templates.slice(0, 5).map(t => t.id) });
  assert.equal(withStarters.constructible.length, 146);
  assertSlotModel(withStarters);
  assert.equal(withStarters.constructible.filter(r => r.slotId === withStarters.slots[0].id).length, 1);
});

test('R2 生命周期配置与规则一致', () => {
  assert.equal(lifecycleRules.growthOnBoardDeparture, false);
  assert.equal(lifecycleRules.growthOnDeckExpel, true);
  assert.deepEqual([...lifecycleRules.deckExpelZones], ['hand', 'discard']);
  assert.equal(lifecycleRules.stageCap, 3);
  assert.equal(lifecycleRules.killLocksTemplate, true);
});
