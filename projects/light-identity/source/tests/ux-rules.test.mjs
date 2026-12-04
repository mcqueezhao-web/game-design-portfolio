import test from 'node:test';
import assert from 'node:assert/strict';
import {rules} from '../dist/src/config/rules.js';
import {newRun,dispatch,addCard} from '../dist/src/core/engine.js';
import {people} from '../dist/src/content/cards.js';
import {snapshotCandidates,selectNight,appearanceWeight} from '../dist/src/core/lifecycle.js';
import {fixture,act,drain,discard,play} from './helpers.mjs';
test('五夜实际均为六钟：结束第六时段后进入结算',()=>{
 assert.deepEqual(rules.nights.map(n=>n.rounds),[6,6,6,6,6]);
 for(let night=0;night<5;night++){
  let s=fixture();s.night=night;s.maxRounds=rules.nights[night].rounds;
  while(s.round<6){s=discard(drain(act(s,{type:'endRound'})));assert.equal(s.phase.kind,'playing');}
  s=discard(drain(act(s,{type:'endRound'})));assert.equal(s.phase.kind,'result');assert.equal(s.round,6);
 }
});
test('五夜颜色保底：200种子、原权重不变、不重复、身份独立分配',()=>{
 for(let night=0;night<5;night++)for(let seed=1;seed<=200;seed++){
  const s=fixture([],seed);s.night=night;
  for(let i=0;i<people.length;i++)if(i%3===0){s.history[people[i].id].nextStage=2;s.history[people[i].id].missed=2;}
  const before=people.map(p=>appearanceWeight(s.history[p.id]));
  const sel=selectNight(s,snapshotCandidates(s,people),rules.nights[night]);
  assert.equal(new Set(sel.characters.map(c=>c.personId)).size,sel.populationTarget);
  for(const color of ['red','green','blue','yellow'])assert.ok(sel.characters.filter(c=>people.find(p=>p.id===c.personId).color===color).length>=rules.nights[night].colorMin[color]);
  assert.equal(sel.characters.filter(c=>c.identity==='threat').length,sel.threatTarget);
  assert.deepEqual(people.map(p=>appearanceWeight(s.history[p.id])),before);
  // Changing only threat quota must not change selected templates or versions.
  const other=fixture([],seed);other.night=night;other.history=structuredClone(s.history);
  const safe=selectNight(other,snapshotCandidates(other,people),{...rules.nights[night],threatMin:0,threatMax:0});
  assert.deepEqual(sel.characters.map(c=>c.personId),safe.characters.map(c=>c.personId));assert.ok(safe.characters.every(c=>c.identity==='safe'));
 }
});
test('颜色短缺不复活、不绕过四区锁定、输出debug',()=>{
 const s=fixture();s.night=4;
 const red=people.filter(p=>p.color==='red');
 red.slice(0,8).forEach(p=>s.history[p.id].dead=true);
 ['hand','draw','discard','field'].forEach((z,i)=>s[z].push(addCard(s,red[i+8].cardId,red[i+8].id)));
 const selection=selectNight(s,snapshotCandidates(s,people),rules.nights[4]);
 assert.equal(selection.characters.filter(c=>red.some(p=>p.id===c.personId)).length,1);
 assert.match(selection.debug.join(' '),new RegExp('red.*要求'+rules.nights[4].colorMin.red+'.*合格候选1'));
 assert.ok(selection.characters.every(c=>!s.history[c.personId].dead));
});
test('开场展示暂停可恢复，展示版与即时版最终规则状态一致',()=>{
 for(let seed=1;seed<=40;seed++){
  let a=newRun(seed,['base'],true),b=newRun(seed);
  assert.equal(a.phase.kind,'opening');
  for(let i=0;i<100;i++){
   if(a.phase.kind==='opening')a=act(a,{type:'advanceOpening'});
   else if(a.phase.kind==='choice'){const p=a.phase;const c=p.min===0?{type:'confirmChoice'}:{type:'target',targetId:p.options.find(id=>!p.selected.includes(id))};a=act(a,c);}
   else break;
  }
  b=drain(b);
  for(const k of ['board','hand','draw','discard','history','rng','score','health'])assert.deepEqual(a[k],b[k],k);
 }
});

test('动作反馈来自实际结算且保留来源名称，抵抗不冒充击杀成功',()=>{
 for(const [def,kind] of [['hunter','kill'],['councillor','recruit'],['patrol','protect'],['detective','inspect']]){
  let s=fixture([def]);s.board[0].identity='safe';if(def==='patrol')s.board[0].known='safe';
  s=play(s,def,s.board[0].id);assert.ok(s.feedback.some(e=>e.kind===kind&&e.target==='cell-0-0'&&e.source));
 }
 let s=fixture(['hunter']);s.board[0].resistance=1;s=play(s,'hunter',s.board[0].id);assert.ok(!s.feedback.some(e=>e.kind==='kill'));
 s=fixture(['survey']);s=play(s,'survey',s.board[0].id);s=act(s,{type:'target',targetId:s.phase.options[0]});assert.equal(s.feedback.filter(e=>e.kind==='mark').length,2);assert.ok(s.feedback.every(e=>e.source==='调查警员'));
 s=fixture(['banker','logistics']);s=play(s,'banker',s.hand[1]);assert.ok(s.feedback.some(e=>e.kind==='banish'&&e.source==='银行家'));
});
