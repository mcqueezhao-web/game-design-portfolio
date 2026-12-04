// R2 生命周期审计：slot/record 牌池模型的真实数字 + 当前有多少张牌能触发"驱逐牌库"（D23 唯一成长路径）。
import { people, cardDefinitions, startingDeck } from '../../dist/src/content/cards.js';
import { characterCatalog } from '../../dist/src/content/catalog-v2.js';
import { rules } from '../../dist/src/config/rules.js';
import { lifecycleRules, deckModel } from '../../dist/src/config/lifecycle.js';
import { buildSlotModel, assertSlotModel } from '../../dist/src/core/slots.js';

const nameOf = Object.fromEntries(characterCatalog.map(c => [c.cardId, c.name]));
const colorOf = Object.fromEntries(characterCatalog.map(c => [c.cardId, c.color]));

const templates = people.map(p => ({ id: p.cardId, copies: rules.copiesPerProfession }));
const model = buildSlotModel({ templates, starterTemplateIds: [] });
assertSlotModel(model);

const deckExpel = Object.entries(cardDefinitions)
  .filter(([, d]) => ['banish', 'purge'].includes(d.effect))
  .map(([id, d]) => ({ id, name: nameOf[id] ?? d.name, color: colorOf[id] ?? d.color, effect: d.effect, zones: d.targetZones ?? ['board'] }))
  .filter(card => card.zones.some(z => lifecycleRules.deckExpelZones.includes(z)));

console.log('== R2 生命周期审计 ==');
console.log(`slot（物理槽位）: ${model.slots.length}`);
console.log(`record（slot×阶段）: ${model.records.length}`);
console.log(`可构造记录: ${model.constructible.length}（起手专属模板只开放 Base，当前牌表没有起手专属模板）`);
console.log(`设计目标（D27）: 122 slot / 356 record（稀有度 26/18/8，副本 3/2/1）`);
console.log(`成长只走驱逐牌库: growthOnBoardDeparture=${lifecycleRules.growthOnBoardDeparture}, growthOnDeckExpel=${lifecycleRules.growthOnDeckExpel}`);
console.log(`击杀锁模板: ${lifecycleRules.killLocksTemplate}; 击杀退回 Base: ${lifecycleRules.killResetsTemplateStage}`);
console.log(`阶段数: ${deckModel.stageRecordsPerSlot}（Base/R1/R2），阶段封顶: R${lifecycleRules.stageCap-1}`);
console.log(`\n能触发"驱逐牌库"（= 唯一成长路径）的牌：${deckExpel.length} 张`);
for (const card of deckExpel) console.log(`  - ${card.name}（${card.color} · ${card.effect} · ${card.zones.join('/')}）`);
const starterDeckCards = startingDeck.map(id => cardDefinitions[id]?.name ?? id);
console.log(`\n起手 5 张：${starterDeckCards.join('、')}`);
console.log(`\n结论：当前 52 张牌里只有 ${deckExpel.length} 张能让牌组变强，成长路径过窄；R5 需要给蓝/黄牌补"触发牌库驱逐"的效果（D24-1）。`);
