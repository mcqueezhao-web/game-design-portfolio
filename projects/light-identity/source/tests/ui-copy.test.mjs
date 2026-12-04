import test from 'node:test';
import assert from 'node:assert/strict';
import {keywords,shortEffect} from '../dist/src/ui/card-copy.js';
import {cardDefinitions} from '../dist/src/content/cards.js';
test('符号按指定范围和原文顺序，抽牌数量与得分不丢失',()=>{
 assert.equal(Object.keys(keywords).length,19);
 assert.ok(!Object.values(keywords).some(k=>/调查警员|长老|驯兽师|守卫|猎人/.test(k.help)));
 const draw=shortEffect(cardDefinitions.logistics,true);assert.ok(draw.includes('data-keyword="抽牌"'));assert.ok(draw.includes('2张'));
 const score=shortEffect(cardDefinitions.investigator,true);assert.ok(score.includes('>+4'));assert.ok(score.includes('data-keyword="+x分"'));assert.ok(score.indexOf('data-keyword="查验"')<score.indexOf('data-keyword="威胁"'));
 assert.ok(shortEffect(cardDefinitions.hunter,true).includes('遗言'));assert.ok(shortEffect(cardDefinitions.hunter,true).includes('data-keyword="遗言"'));
});
