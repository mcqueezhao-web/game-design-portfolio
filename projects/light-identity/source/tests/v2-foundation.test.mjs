import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, addCard } from '../dist/src/core/engine.js';
import { characterCatalog } from '../dist/src/content/catalog-v2.js';
import { rectangularLayout } from '../dist/src/content/layout-v2.js';
import { heldTemplates, appearanceWeight, snapshotCandidates, selectNight,
  commitNightSelection, recordBoardDeparture, nextAppearanceStage, upgradeByDeckExpel } from '../dist/src/core/lifecycle.js';

function fixture(seed = 42) {
  const s = newRun(seed);
  s.lifecycleCommittedNight=undefined; s.tasks=[]; s.phase={kind:'playing'}; s.resolving=null; s.cards = {}; s.hand = []; s.draw = []; s.discard = []; s.field = []; s.history = {};
  for (const p of characterCatalog) s.history[p.id] = { dead:false, exits:0, missed:0, tags:[], stage:1 };
  return s;
}
const fixed = (people, threats = 0) => ({ peopleMin:people, peopleMax:people, threatMin:threats, threatMax:threats });

test('V2牌表：52个独立模板、156段原文、四种颜色各13，不加载历史表', () => {
  assert.equal(characterCatalog.length, 52);
  assert.equal(new Set(characterCatalog.map(c => c.id)).size, 52);
  assert.equal(new Set(characterCatalog.map(c => c.name)).size, 52);
  for (const color of ['red','green','blue','yellow']) assert.equal(characterCatalog.filter(c => c.color === color).length, 13);
  for (const c of characterCatalog) {
    assert.equal(c.texts.length, 3);
    c.texts.forEach((t,i) => { assert.equal(t.cell, `${['F','G','H'][i]}${c.sourceRow}`); assert.ok(t.text.trim()); });
  }
  const driver = characterCatalog.find(c => c.cardId === 'driver');
  assert.equal(new Set(driver.texts.map(t => t.text)).size, 1, '刻意相同的三个版本必须保留');
});

test('V2锁定：四牌区任一同模板实例即锁定，移除一个不解锁，全部移除才解锁', () => {
  for (const zone of ['draw','hand','discard','field']) {
    const s = fixture(), p = characterCatalog[0];
    const a = addCard(s, 'detective', p.id), b = addCard(s, 'detective', p.id);
    s[zone].push(a, b);
    assert.ok(heldTemplates(s).has(p.id));
    assert.ok(!snapshotCandidates(s, characterCatalog).candidates.some(c => c.id === p.id));
    s[zone].shift(); delete s.cards[a];
    assert.ok(heldTemplates(s).has(p.id));
    s[zone].shift(); delete s.cards[b];
    assert.ok(snapshotCandidates(s, characterCatalog).candidates.some(c => c.id === p.id));
    recordBoardDeparture(s, p.id, 'kill');
    assert.ok(!snapshotCandidates(s, characterCatalog).candidates.some(c => c.id === p.id));
  }
});

test('V2阶段：D23 成长只走"驱逐牌库"；棋盘离场（招募/驱逐/保护/自然）一律不升级；Return2封顶', () => {
  const s = fixture(), id = characterCatalog[0].id, h = s.history[id];
  for (const reason of ['recruit','natural','banish','protect']) {
    recordBoardDeparture(s, id, reason);
    assert.equal(h.stage, 1);
    assert.equal(nextAppearanceStage(h), 1, `${reason} 不升级（D23）`);
  }
  assert.equal(h.exits, 4, '所有非击杀离场都计入离场次数（招募/自然/驱逐/保护）');
  h.missed = 3;
  assert.equal(nextAppearanceStage(h), 1, '缺席不改变阶段');
  assert.equal(upgradeByDeckExpel(s, id), 2, '驱逐牌库 → +1 阶');
  assert.equal(upgradeByDeckExpel(s, id), 3);
  for (let i = 0; i < 10; i++) upgradeByDeckExpel(s, id);
  assert.equal(nextAppearanceStage(h), 3, 'R2 封顶');
  recordBoardDeparture(s, id, 'kill');
  assert.equal(appearanceWeight(h), 0, '击杀后本局锁定');
  assert.equal(h.stage, 1, 'D22：击杀让同名牌退回 Base');
});

test('V2确认：成功登场后保留当前权重；基础人物缺席不补偿；回归补偿320封顶', () => {
  const s = fixture(), p = characterCatalog[0], base = characterCatalog[1];
  upgradeByDeckExpel(s, p.id); s.history[p.id].missed = 2;
  let selection = selectNight(s, snapshotCandidates(s, [p]), fixed(1));
  commitNightSelection(s, selection);
  assert.equal(s.history[p.id].stage, 2);
  assert.equal(appearanceWeight(s.history[p.id]), Math.min(320, 200 + 40 * s.history[p.id].missed));
  const kept = appearanceWeight(s.history[p.id]);
  recordBoardDeparture(s, p.id, 'natural');
  assert.equal(appearanceWeight(s.history[p.id]), kept, '自然离场不重置权重');
  for (let i = 0; i < 5; i++) {
    s.night++; selection = selectNight(s, snapshotCandidates(s, [p, base]), fixed(0));
    commitNightSelection(s, selection);
  }
  assert.equal(appearanceWeight(s.history[p.id]), 320);
  assert.equal(s.history[base.id].missed, 0); assert.equal(appearanceWeight(s.history[base.id]), 100);
});

test('V2夜初快照：夜中解锁不补偿，夜中锁定不改变本夜资格；补偿不能重复提交', () => {
  const s = fixture(), [a,b] = characterCatalog;
  upgradeByDeckExpel(s, a.id); upgradeByDeckExpel(s, b.id); upgradeByDeckExpel(s, b.id);
  for (const p of [a,b]) s.history[p.id].missed = 2;
  const ownedA = addCard(s, 'detective', a.id); s.hand.push(ownedA);
  const snapshot = snapshotCandidates(s, [a,b]);
  s.hand = []; delete s.cards[ownedA];
  const ownedB = addCard(s, 'detective', b.id); s.discard.push(ownedB);
  const selection = selectNight(s, snapshot, fixed(0)); commitNightSelection(s, selection);
  assert.equal(appearanceWeight(s.history[a.id]), 200 + 40 * s.history[a.id].missed);
  assert.equal(appearanceWeight(s.history[b.id]), 200 + 40 * s.history[b.id].missed);
  assert.throws(() => commitNightSelection(s, selection), /已结算/);
});

test('V2候选不足：不复制、不复活；保留原威胁目标，实际人物全部为威胁；零候选也正常', () => {
  const s = fixture(), [a,b,c] = characterCatalog;
  recordBoardDeparture(s, a.id, 'kill');
  const owned = addCard(s, 'detective', b.id); s.field.push(owned);
  let selection = selectNight(s, snapshotCandidates(s, [a,b,c]), fixed(12,5));
  assert.equal(selection.populationTarget, 12); assert.equal(selection.threatTarget, 5);
  assert.deepEqual(selection.characters, [{ personId:c.id, stage:1, identity:'threat' }]);
  recordBoardDeparture(s, c.id, 'kill');
  selection = selectNight(s, snapshotCandidates(s, [a,b,c]), fixed(12,5));
  assert.equal(selection.characters.length, 0);
});

test('V2选择：同种子复现、52模板不重复，身份每夜重抽且安全/威胁总数符合配置', () => {
  const s = fixture(123), r = fixture(123), cfg = fixed(36,15);
  const a = selectNight(s, snapshotCandidates(s, characterCatalog), cfg);
  const b = selectNight(r, snapshotCandidates(r, characterCatalog), cfg);
  assert.deepEqual(a, b);
  assert.equal(new Set(a.characters.map(c => c.personId)).size, 36);
  assert.equal(a.characters.filter(c => c.identity === 'threat').length, 15);
  const p = characterCatalog[0]; s.night++;
  const safe = selectNight(s, snapshotCandidates(s, [p]), fixed(1,0));
  assert.equal(safe.characters[0].identity, 'safe');
  s.night++;
  const threat = selectNight(s, snapshotCandidates(s, [p]), fixed(1,1));
  assert.equal(threat.characters[0].identity, 'threat');
});

test('V2布局：五夜完整格子、实际占用数、稳定坐标、可复现；支持大于6×6', () => {
  const configs = [[4,4,11],[5,4,14],[5,5,18],[6,5,25],[6,6,30],[8,9,40]];
  for (const [columns,rows,count] of configs) for (let seed = 1; seed <= 20; seed++) {
    const grid = rectangularLayout(columns, rows, count, { rng:seed });
    assert.deepEqual(grid, rectangularLayout(columns, rows, count, { rng:seed }));
    assert.equal(grid.length, columns*rows);
    assert.equal(grid.filter(c => c.occupied).length, count);
    assert.equal(new Set(grid.map(c => c.id)).size, grid.length);
    assert.ok(grid.every(c => c.x >= 0 && c.x < columns && c.y >= 0 && c.y < rows));
  }
  assert.ok(rectangularLayout(4,4,0,{rng:1}).every(c => !c.occupied));
  assert.ok(rectangularLayout(6,6,36,{rng:1}).every(c => c.occupied));
  assert.throws(() => rectangularLayout(4,4,17,{rng:1}));
});
