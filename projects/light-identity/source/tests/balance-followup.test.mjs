import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {makeRuntime} from '../scripts/balance/runtime.mjs';
import {fixture} from './helpers.mjs';
import {people} from '../dist/src/content/cards.js';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {simulate} from '../scripts/balance/simulation.mjs';
import {collector,classifyContribution,counterplay} from '../scripts/balance/followup.mjs';
import {describe} from '../scripts/balance/policy.mjs';
const engines={};for(const variant of ['A0','A1','A2'])engines[variant]=(await makeRuntime(fileURLToPath(new URL(`../artifacts/followup-tests/${variant}`,import.meta.url)),{variant})).engine;
function board(defs){const s=fixture(defs);s.board[11].personId=people.find(p=>p.cardId==='old-patrol').id;s.board[11].stage=2;for(const c of s.board)c.marked=true;return s;}
function action(e,s,c){const r=e.dispatch(s,c);assert.equal(r.error,undefined);return r.state;}
test('A1 followup observation remains identical to the new formal baseline on every command',()=>{
 for(let seed=1;seed<=20;seed++){const c=collector();const r=c.finish(simulate(engines.A1,newRun(seed,['base'],true),'rules',false,(b,cmd,a)=>{assert.deepEqual(a,dispatch(b,cmd).state);c.command(b,cmd,a);},c));assert.ok(!r.truncated);}
});
test('single inspection protects new target in A1 and A2, consumes same matching permutation',()=>{
 const s=board(['detective']);const outcomes=[];
 for(const v of ['A0','A1','A2']){const e=engines[v];e.configure(null);let r=action(e,s,{type:'play',cardId:s.hand[0]});r=action(e,r,{type:'target',targetId:s.board[0].id});outcomes.push(r);}
 assert.equal(outcomes[0].board[0].present,false);assert.equal(outcomes[1].board[0].present,true);assert.equal(outcomes[2].board[0].present,true);
 assert.equal(outcomes[0].rng,outcomes[1].rng);assert.equal(outcomes[1].rng,outcomes[2].rng);
});
test('multi inspection events: A1 can hit later revealed target; A2 retains last newly inspected target',()=>{
 const s=board(['ranger']);const outcomes={};
 for(const v of ['A1','A2']){const e=engines[v];let r=action(e,s,{type:'play',cardId:s.hand[0]});
  for(const targetId of [s.board[0].id,s.board[1].id])r=action(e,r,{type:'target',targetId});
  if(r.phase.kind==='choice')r=action(e,r,{type:'confirmChoice'});outcomes[v]=r;
 }
 assert.equal(outcomes.A1.board[1].present,false);assert.equal(outcomes.A2.board[1].present,true);assert.equal(outcomes.A2.board[0].present,false);
});
test('A2 intersects snapshot with current protected legality',()=>{
 const s=board(['detective']);s.board[1].known='safe';s.board[1].protected=true;
 let r=action(engines.A2,s,{type:'play',cardId:s.hand[0]});r=action(engines.A2,r,{type:'target',targetId:s.board[0].id});
 assert.equal(r.board[1].present,true);assert.equal(r.board[0].present,true);
});
test('non-contribution taxonomy separates lack of targets, policy choice, skill gap and horizon',()=>{
 const base={drawn:{},exposures:[],used:null,effective:null};
 assert.equal(classifyContribution({...base,drawn:null}),'C1');
 assert.equal(classifyContribution({...base,exposures:[{legal:false}]}),'C2');
 assert.equal(classifyContribution({...base,exposures:[{legal:true}]}),'C3');
 assert.equal(classifyContribution({...base,used:{},exposures:[{legal:true}]}),'C4');
 assert.equal(classifyContribution({...base,unsupportedLegal:true}),'C5');
 assert.equal(classifyContribution(base),'C6');
 assert.equal(classifyContribution({...base,effective:{}}),'effective');
});
test('counterplay separates broad information search from direct removal/growth, without hidden identity',()=>{
 const s=board(['survey']);s.board[0].marked=false;const a=counterplay(s,describe(s,'rules'));assert.equal(a.broad,true);assert.equal(a.direct,false);
 const b=structuredClone(s);for(const c of b.board)if(!c.known)c.identity='threat';assert.deepEqual(counterplay(b,describe(b,'rules')),a);
});
test('recruited known Safe retained in conversion ledger after board slot is cleared',()=>{
 const s=board(['recruitment','logistics']);s.board[0].known='safe';const c=collector();
 const r=c.finish(simulate(engines.A0,s,'rules',false,c.command,c));
 assert.ok(r.followup.publicSafe.some(p=>p.recruited));assert.ok(r.cards.every(c=>[1,2,3].includes(c.stage)&&c.cause));
});
test('window probe settles resolving card into a zone before checking recruiter legality',()=>{
 const s=board(['detective','recruitment']),c=collector();
 const r=c.finish(simulate(engines.A0,s,'rules',false,c.command,c));
 assert.ok(r.followup.old.some(t=>t.closed&&t.lostSafe.length));
});
