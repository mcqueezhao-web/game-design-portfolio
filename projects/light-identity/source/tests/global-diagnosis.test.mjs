import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {inferPublic} from '../scripts/global/solver.mjs';
import {strategies,describe,nextCommand,orderCards,targetScore} from '../scripts/global/policy.mjs';
import {globalObserver} from '../scripts/global/observe.mjs';
import {aggregate,dist} from '../scripts/global/statistics.mjs';
import {makeRuntime} from '../scripts/balance/runtime.mjs';
import {simulate} from '../scripts/balance/simulation.mjs';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {fixture} from './helpers.mjs';
import {publicBoard} from '../dist/src/core/queries.js';
const {engine}=await makeRuntime(fileURLToPath(new URL('../artifacts/global-tests',import.meta.url)));
test('public solver proves zero/all and subset constraints; contradictions are not usable facts',()=>{
 const b=[{id:'a',x:0,y:0,present:true,marked:true,known:null,number:0},{id:'b',x:1,y:0,present:true,marked:false,known:null}];
 assert.deepEqual(inferPublic(b).inferred,{a:'safe',b:'safe'});b[0].number=2;assert.deepEqual(inferPublic(b).inferred,{a:'threat',b:'threat'});
 b[0].number=3;assert.equal(inferPublic(b).contradiction,true);assert.deepEqual(inferPublic(b).inferred,{});
});
test('global policies do not read hidden identity or RNG when public clues are unchanged',()=>{
 const a=fixture(['detective','recruitment','survey']),b=structuredClone(a);b.rng=999;b.board.forEach(c=>{if(c.present)c.identity='threat';});
 for(const p of strategies)assert.deepEqual(nextCommand(a,p,{},describe(a,p)),nextCommand(b,p,{},describe(b,p)));
});
test('all six policies reach five-night terminal or recorded death; observation preserves formal dispatch',()=>{
 const runs=[];
 for(const strategy of strategies){const obs=globalObserver();const r=simulate(engine,newRun(19,['base'],true),strategy,false,(s,c,a)=>{assert.deepEqual(a,dispatch(s,c).state);obs.command(s,c,a);},{...obs,lastNight:5,describe,nextCommand});
  assert.ok(!r.truncated);assert.ok(r.nights[5]?.completed||r.outcome==='failed');assert.ok(r.global.nights.every(n=>Object.values(n.stages).reduce((a,b)=>a+b,0)===n.population));
  assert.equal(r.settledScore,r.global.nights.reduce((n,t)=>n+(t.result?.score??0),0));runs.push(r);
 }
 const summary=aggregate(runs);assert.equal(summary.n,6);assert.equal(summary.completed+summary.failed,6);
});
test('quantiles retain missing data and planned FIFO changes actual order',()=>{
 assert.equal(dist([null,undefined]).mean,null);assert.equal(dist([0,1,2,3,4]).p25,1);
 const s=fixture(['recruitment','detective','logistics']);assert.notDeepEqual(orderCards(s,s.hand,'fifo'),s.hand);assert.deepEqual(orderCards(s,s.hand,'growth'),s.hand);
});
test('return pilot invests in Base but stops protecting advanced targets before harvest',()=>{
 const s=fixture(['patrol','recruitment']);s.board[0].known='safe';s.board[0].stage=1;
 assert.ok(targetScore(s,{effect:'protect'},s.board[0].id,'return')>0);
 s.board[0].stage=2;assert.ok(targetScore(s,{effect:'protect'},s.board[0].id,'return')<0);
 assert.ok(targetScore(s,{effect:'recruit'},s.board[0].id,'return')>0);
});
test('public constraint deductions match hidden truth in 200 generated test boards (truth used only by assertion)',()=>{
 for(let seed=1;seed<=200;seed++){
  const s=newRun(seed,['base'],true);for(const [i,c]of s.board.entries())if(c.present){c.marked=i%3!==0;if(i%5===0)c.known=c.identity;}
  const result=inferPublic(publicBoard(s),s.clueMode);assert.equal(result.contradiction,false);
  for(const [id,identity]of Object.entries(result.inferred))assert.equal(identity,s.board.find(c=>c.id===id).identity);
 }
});
test('early death is retained and unreached later nights are explicitly censored',()=>{
 const s=fixture(['councillor']);s.health=1;s.board[0].identity='threat';let step=0;
 const obs=globalObserver(),r=simulate(engine,s,'combined',false,obs.command,{...obs,lastNight:5,describe,nextCommand(){return step++===0?{type:'play',cardId:s.hand[0]}:{type:'target',targetId:s.board[0].id};}});
 const a=aggregate([r]);assert.equal(a.failed,1);assert.equal(a.nights[0].failed,1);assert.equal(a.nights[1].reached,0);assert.equal(a.nights[1].censoredBeforeArrival,1);assert.equal(a.nights[1].score.mean,null);
});
