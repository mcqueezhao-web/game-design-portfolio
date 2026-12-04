import {writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {newRun} from '../../dist/src/core/engine.js';
import {definition,targetsFor} from '../../dist/src/core/queries.js';
import {makeRuntime} from '../balance/runtime.mjs';
import {simulate} from '../balance/simulation.mjs';
import {describe,nextCommand,orderCards,targetScore,cardValue} from './policy.mjs';
import {globalObserver} from './observe.mjs';
import {dist} from './statistics.mjs';
const dir='artifacts/global/branches';await mkdir(dir,{recursive:true});const {engine}=await makeRuntime(dir+'/runtime'),samples={information:[],fifo:[],safe:[],threat:[]},limit=40;
const clone=s=>structuredClone(s),seen={information:new Set(),fifo:new Set(),safe:new Set(),threat:new Set()};
function capture(s){if(s.night>=4)return;
 const save=(key,extra={})=>{if(samples[key].length>=limit||seen[key].has(s.seed))return;seen[key].add(s.seed);samples[key].push({state:clone(s),...extra});};
 if(s.phase.kind==='target'&&definition(s,s.phase.cardId).effect==='inspect'&&targetsFor(s,definition(s,s.phase.cardId),s.phase.cardId).length>=2)save('information');
 if(s.phase.kind==='discard'&&[...s.hand,...(s.phase.intent==='night'?s.field:[])].length>=2)save('fifo');
 if(s.phase.kind==='playing'){
  const actions=describe(s,'combined').actions.filter(a=>a.legal&&(!a.field?!['field','continuous'].includes(a.d.timing):true)&&!a.d.cost&&!a.d.all);
  for(const [key,x,y,identity]of [['safe','protect','recruit','safe'],['threat','banish','kill','threat']]){
   const eligible=id=>s.board.some(c=>c.id===id&&c.known===identity)&&targetScore(s,{effect:x},id,'return')>=(key==='safe'?30:27);
   const a=actions.find(a=>a.effect===x&&a.targets.some(id=>eligible(id)&&actions.some(b=>b.effect===y&&b.targets.includes(id))));
   if(a){const b=actions.find(b=>b.effect===y&&b.targets.some(id=>a.targets.includes(id)&&eligible(id))),target=a.targets.find(id=>b.targets.includes(id)&&eligible(id));save(key,{a:{cardId:a.id,type:a.field?'activate':'play'},b:{cardId:b.id,type:b.field?'activate':'play'},target});}
  }
 }
}
for(let seed=1;seed<=100;seed++){
 simulate(engine,newRun(seed,['base'],true),'combined',false,capture,{lastNight:5,describe,nextCommand});
 if(seed%25===0)console.log('branch discovery',seed,Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,v.length])));
}
const output={discoveryRuns:100,maxPerExperiment:limit,experiments:{}};
for(const [key,ss]of Object.entries(samples)){
 const pairs=[];
 for(const sample of ss){const state=sample.state,hash=createHash('sha256').update(JSON.stringify(state)).digest('hex'),branches=[];
  for(const mode of ['A','B']){let first=true,targetPending=['safe','threat'].includes(key),discarding=key==='fifo',rand=(state.seed*1664525+1013904223)>>>0;
   const randomIndex=n=>{rand=(Math.imul(rand,1664525)+1013904223)>>>0;return rand%n;};
   const choose=(s,strategy,ctx,desc)=>{
    if(first){first=false;
     if(key==='information'){const d=definition(s,s.phase.cardId),ids=targetsFor(s,d,s.phase.cardId);return {type:'target',targetId:mode==='A'?ids.sort((a,b)=>targetScore(s,d,b,'information')-targetScore(s,d,a,'information'))[0]:ids[randomIndex(ids.length)]};}
     if(targetPending)return sample[mode==='A'?'a':'b'];
    }
    if(targetPending&&s.phase.kind==='target'){targetPending=false;return {type:'target',targetId:sample.target};}
    if(targetPending&&s.phase.kind==='choice'&&s.phase.task.kind==='applyMany'&&s.phase.options.includes(sample.target)){targetPending=false;return {type:'target',targetId:sample.target};}
    if(discarding){if(s.phase.kind==='discard'){const ids=[...s.hand,...(s.phase.intent==='night'?s.field:[])];return {type:'discard',cardId:mode==='A'?orderCards(s,ids,'fifo')[0]:ids[randomIndex(ids.length)]};}discarding=false;}
    return nextCommand(s,'combined',ctx,desc);
   };
   const obs=globalObserver();let final;
   const r=simulate(engine,state,'combined',false,obs.command,{...obs,lastNight:Math.min(5,state.night+2),describe,nextCommand:choose,finishState(s,r){obs.finishState(s,r);final=s;}});
   branches.push({mode,score:r.settledScore-state.totalScore,health:r.health,held:Object.values(final.cards).filter(c=>c.personId).length,quality:Object.keys(final.cards).reduce((n,id)=>n+cardValue(definition(final,id)),0),
    effectiveEvents:r.events.filter(e=>e.type==='event'&&['inspect','recruit','kill'].includes(e.data.kind)||e.type==='award'&&e.data.amount>0).length,
    legalMean:r.global.nights.reduce((n,t)=>n+t.legalSum,0)/Math.max(1,r.global.nights.reduce((n,t)=>n+t.decisions,0)),growthPeriods:r.periods.filter(p=>p.decisions.some(d=>d.safeGrowth)).length,
    returnRecruits:r.global.investments.filter(i=>i.recruited).length,clearNights:r.global.nights.filter(n=>n.cleared).length,comboPeriods:r.periods.filter(p=>r.events.some(e=>e.tick===p.tick&&e.type==='draw')&&r.events.some(e=>e.tick===p.tick&&e.type==='event'&&e.data.kind==='recruit')).length,
    failed:r.outcome==='failed',truncated:r.truncated,endRng:r.endRng,commands:r.steps});
  }
  pairs.push({seed:state.seed,night:state.night+1,round:state.round,initialHash:hash,branches});
 }
 const delta={};for(const key of ['score','health','held','quality','effectiveEvents','legalMean','growthPeriods','returnRecruits','clearNights','comboPeriods'])delta[key]=dist(pairs.map(p=>p.branches[0][key]-p.branches[1][key]));
 output.experiments[key]={n:pairs.length,delta,failedBranches:pairs.flatMap(p=>p.branches).filter(b=>b.failed).length,rngDiverged:pairs.filter(p=>p.branches[0].endRng!==p.branches[1].endRng).length,pairs};
}
await writeFile('docs/Global_Decision_Experiments.json',JSON.stringify(output,null,2));console.log('Saved paired decision experiments');
