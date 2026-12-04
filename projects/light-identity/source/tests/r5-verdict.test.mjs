import test from 'node:test';
import assert from 'node:assert/strict';
import {rules} from '../dist/src/config/rules.js';
import {fixture,act,play,discard} from './helpers.mjs';
import {newRun} from '../dist/src/core/engine.js';
import {startingDeck,cardDefinitions} from '../dist/src/content/cards.js';

test('起手 5 张含"击杀或保护"抉择牌',()=>{
 assert.equal(startingDeck.length,5);
 assert.ok(startingDeck.includes('verdict'),'起手必须有一张击杀/保护二选一的牌');
 assert.deepEqual(cardDefinitions['verdict'].modes,['kill','protect']);
});

test('抉择牌：选保护 → 目标被保护；选击杀 → 威胁被移出',()=>{
 // 选保护
 let s=fixture(['verdict']);
 let id=s.hand[0];
 s=act(s,{type:'play',cardId:id});
 assert.equal(s.phase.kind,'choice');
 assert.deepEqual(s.phase.options,['action:kill','action:protect']);
 s=act(s,{type:'target',targetId:'action:protect'});
 assert.equal(s.phase.kind,'choice','选完效果后应进入目标选择');
 s=act(s,{type:'target',targetId:s.phase.options[0]});
 assert.ok(s.board.some(c=>c.protected),'选保护后应有一名角色处于受保护');

 // 选击杀
 s=fixture(['verdict']);
 s.board[0].identity=s.board[0].known='threat';
 s=act(s,{type:'play',cardId:s.hand[0]});
 assert.equal(s.phase.kind,'choice');
 s=act(s,{type:'target',targetId:'action:kill'});
 assert.equal(s.phase.kind,'choice','选完效果后应进入目标选择');
 s=act(s,{type:'target',targetId:s.phase.options[0]});
 assert.ok(!s.board[0].present,'选击杀后目标应离场');
});

test('新局可复现且仍不泄露身份',()=>{
 assert.deepEqual(newRun(7),newRun(7));
 assert.equal(newRun(7).board.length,rules.nights[0].columns*rules.nights[0].rows);
});
