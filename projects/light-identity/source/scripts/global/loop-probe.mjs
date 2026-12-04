import {writeFile} from 'node:fs/promises';
import {newRun,addCard,dispatch,assertInvariants} from '../../dist/src/core/engine.js';
import {people} from '../../dist/src/content/cards.js';
import assert from 'node:assert/strict';
// A legal synthetic state, not a claimed natural opening trajectory.
let s=newRun(8721,['base'],true);
Object.assign(s,{cards:{},hand:[],draw:[],discard:[],field:[],tasks:[],resolving:null,phase:{kind:'playing'},score:0,drawEvents:0,usedField:{},triggerCounts:{}});
const add=id=>addCard(s,id,people.find(p=>p.cardId===id).id,id==='sister'?2:1);
s.hand.push(add('nomad'));s.discard.push(add('travelling-merchant'));s.field.push(add('sister'));assertInvariants(s);
const initial=structuredClone(s),scores=[];
for(let i=0;i<60;i++){const r=dispatch(s,{type:'play',cardId:s.hand[0]});if(r.error)throw Error(r.error);s=r.state;assertInvariants(s);scores.push(s.score);}
for(const zone of ['hand','draw','discard','field'])assert.deepEqual(s[zone],initial[zone]);
assert.equal(s.round,initial.round);assert.equal(s.health,initial.health);assert.equal(s.score,295);
const result={kind:'synthetic legal-state witness',seed:8721,plays:60,nightUnchanged:s.night===initial.night,roundUnchanged:s.round===initial.round,hand:s.hand,discard:s.discard,scoreGain:s.score-initial.score,drawEvents:s.drawEvents,initial,final:s,scores,naturalReachability:'Not reconstructed from the five-card starting deck; requires deck thinning and an R1 sister. No claim that benchmark agents found this loop.'};
await writeFile('docs/Global_Loop_Witness.json',JSON.stringify(result,null,2));console.log('Loop witness:',result.scoreGain,'points in same round after',result.plays,'plays');
