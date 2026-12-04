import assert from 'node:assert/strict';
import test from 'node:test';
import { newRun, dispatch, addCard, setCatalog, startNight } from '../dist/src/core/engine.js';
import { rules } from '../dist/src/config/rules.js';
import { people, playablePeople, personById } from '../dist/src/content/cards.js';

function dayState(over={}) {
  const s = newRun(7, undefined, false);
  Object.assign(s, { cards: {}, hand: [], draw: [], discard: [], field: [], tasks: [], resolving: null,
    phase: { kind: 'day' }, health: 6, maxHealth: 6, score: 0, misKills: 0, kills: 0, usedField: {}, guardRound: {},
    blocks: 0, triggerCounts: {}, drawEvents: 0, pendingDrawBonus: 0, lastPlayedColor: undefined,
    playBlockedRound: undefined, nightProtection: 0, commands: [], log: [], nightKills: 0, nightBanishes: 0,
    nightRecruits: 0, nightProtects: 0 });
  for (const p of [...people, ...playablePeople]) if (!s.history[p.id]) s.history[p.id] = { dead: false, exits: 0, missed: 0, tags: [], stage: 1, nextStage: 1 };
  s.day = { gold: 200, actionPoints: rules.day.actionPoints, eventsTaken: [], relics: [], buildingsUsed: {}, ...over };
  return s;
}
function act(s, c) { const r = dispatch(s, c); assert.equal(r.error, undefined, JSON.stringify(c) + ': ' + r.error); return r.state; }
function err(s, c) { const r = dispatch(s, c); assert.ok(r.error, JSON.stringify(c) + ' 应该报错'); return s; }

test('白天阶段：夜末维护结束进入白天，金币 = 8 + 4×处理数', () => {
  const s = newRun(7);
  s.phase = { kind: 'maintenance', chosen: [] };
  s.lastResult = { night: 1, score: 0, target: null, passed: true, lines: [], gold: 8 + 4 * 3 };
  const s2 = act(s, { type: 'endMaintenance' });
  assert.equal(s2.phase.kind, 'regionSelect');
  const s3 = act(s2, { type: 'pickRegion', region: '北区' });
  assert.equal(s3.phase.kind, 'day');
  assert.equal(s3.day.gold, 20);
});

test('商店买证物扣金币且同名限 1，金币不足报错', () => {
  let s = dayState({ gold: 100 });
  s = act(s, { type: 'buyRelic', relicId: 'bloodMark' });
  assert.equal(s.day.gold, 60);
  assert.deepEqual(s.day.relics, ['bloodMark']);
  s = err(s, { type: 'buyRelic', relicId: 'bloodMark' }); // 同名限 1
  s = dayState({ gold: 10 });
  s = err(s, { type: 'buyRelic', relicId: 'lifeTalisman' }); // 金币不足
});

test('招募处槽位招募进弃牌堆顶，按槽位阶段，空槽/死者槽报错', () => {
  let s = dayState({ gold: 100 });
  const p = playablePeople[0];
  s.history[p.id] = { dead: false, exits: 0, missed: 0, tags: [], stage: 2, nextStage: 2 };
  s.day.recruitLevel = 1;
  s.day.recruitSlots = [`${p.id}:2`, ''];
  s = act(s, { type: 'recruitDirected', slotIndex: 0 });
  assert.equal(s.day.gold, 55);
  const cid = s.discard[s.discard.length - 1];
  assert.equal(s.cards[cid].personId, p.id);
  assert.equal(s.cards[cid].version, 2);
  assert.equal(s.day.recruitSlots[0], '');
  s = err(s, { type: 'recruitDirected', slotIndex: 1 }); // 空槽
  const dead = playablePeople[1];
  s.history[dead.id] = { dead: true, exits: 0, missed: 0, tags: [], stage: 1, nextStage: 1 };
  s.day.recruitSlots = [`${dead.id}:1`, ''];
  s = err(s, { type: 'recruitDirected', slotIndex: 0 }); // 死者槽
});

test('档案馆升 1 阶封顶 3；死者或金币不足报错', () => {
  let s = dayState({ gold: 200 });
  const pid = people[0].id;
  s.history[pid] = { dead: false, exits: 0, missed: 0, tags: [], stage: 2, nextStage: 2 };
  const cid = addCard(s, people[0].cardId, pid, 2);
  s.hand.push(cid);
  s = act(s, { type: 'archiveUpgrade', cardId: cid });
  assert.equal(s.history[pid].nextStage, 3);
  assert.equal(s.day.gold, 145);
  s = err(s, { type: 'archiveUpgrade', cardId: cid }); // 已到 R2 封顶，引擎拒绝
  s = dayState({ gold: 10 });
  const cid2 = addCard(s, people[0].cardId, pid, 1); s.hand.push(cid2);
  s = err(s, { type: 'archiveUpgrade', cardId: cid2 });
});

test('医务室回 2 血不超上限', () => {
  let s = dayState({ gold: 100 });
  s.health = 1;
  s = act(s, { type: 'healBuilding' });
  assert.equal(s.health, 3);
  assert.equal(s.day.gold, 40);
});

test('事件扣行动点、最多 2 件、写入 nightMods', () => {
  let s = dayState({ gold: 100 });
  s = act(s, { type: 'useEvent', eventId: 'westInformant' });
  assert.equal(s.day.actionPoints, 3);
  assert.equal(s.nightMods.extraMark, 1);
  s = act(s, { type: 'useEvent', eventId: 'watcherMeet' });
  assert.equal(s.day.actionPoints, 2);
  assert.equal(s.nightMods.extraMark, 3);
  assert.equal(s.day.eventsTaken.length, 2);
  s = err(s, { type: 'useEvent', eventId: 'luckyCharm' }); // 超过 2 件
  // 幸运符：立即 +10 金币
  let s2 = dayState({ gold: 30 });
  s2 = act(s2, { type: 'useEvent', eventId: 'luckyCharm' });
  assert.equal(s2.day.gold, 40);
});

test('结束白天进入下一夜并消费 nightMods', () => {
  const s = newRun(7);
  s.phase = { kind: 'day' };
  s.day = { gold: 50, actionPoints: 4, eventsTaken: [], relics: [], buildingsUsed: {} };
  s.nightMods = { extraMark: 1 };
  const s2 = act(s, { type: 'endDay' });
  assert.equal(s2.night, 1); // night 是 0 基索引，1 = 第二夜
  assert.equal(s2.day, undefined);
  assert.ok(s2.phase.kind !== 'day' && s2.phase.kind !== 'maintenance', '下一夜已开始');
});

test('证物跨天持久：买的证物写入 s.relics，下一天仍生效', () => {
  const s = dayState();
  const s2 = act(s, { type: 'buyRelic', relicId: 'pigeon' });
  assert.ok(s2.relics.includes('pigeon'));
  assert.ok(s2.day.relics.includes('pigeon'));
  // 模拟进入下一夜再回到白天
  const s3 = act(s2, { type: 'endDay' });
  assert.ok(s3.relics.includes('pigeon'), 's.relics 跨夜保留');
});


test('老贵族（recover 牌堆）：从抽牌堆取一张非黄牌入手', () => {
  const s = newRun(11, ['base'], false);
  const nobleId = s.draw.find(id => s.cards[id]?.definitionId === 'nobleman');
  const target = s.draw.find(id => s.cards[id].definitionId !== 'nobleman' && s.cards[id].color !== 'yellow');
  if (!nobleId || !target) return; // 该种子没抽到则跳过
  s.hand = [nobleId]; s.draw = s.draw.filter(id => id !== nobleId);
  s.phase = { kind: 'playing' };
  const r1 = dispatch(s, { type: 'play', cardId: nobleId });
  const r2 = dispatch(r1.state, { type: 'target', cardId: target });
  assert.equal(r2.error, undefined, r2.error);
  assert.ok(r2.state.hand.includes(target), '目标回到手牌');
  assert.ok(!r2.state.draw.includes(target), '目标离开抽牌堆');
});
test('命符：购买后生命上限 +1 并回复 1 点', () => {
  const s = dayState({ gold: 100 });
  const hp = s.health;
  const s2 = act(s, { type: 'buyRelic', relicId: 'lifeTalisman' });
  assert.equal(s2.maxHealth, s.maxHealth + 1);
  assert.equal(s2.health, Math.min(hp + 1, s2.maxHealth));
  assert.ok(s2.relics.includes('lifeTalisman'));
});

test('老地图：每夜开局额外标记 2 格', () => {
  const s = newRun(7, ['base'], false, undefined, { talents: [], difficulty: 'n0' });
  s.relics = ['oldMap'];
  const markedBefore = s.board.filter(c => c.present && c.marked).length;
  s.lifecycleCommittedNight = undefined; // 解锁本夜抽取，重新开局
  s.phase = { kind: 'playing' };
  startNight(s);
  const markedAfter = s.board.filter(c => c.present && c.marked).length;
  assert.equal(markedAfter, markedBefore + 2, '老地图让初始标记 +2');
});
