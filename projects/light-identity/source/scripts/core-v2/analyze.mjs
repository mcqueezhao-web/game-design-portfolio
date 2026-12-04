import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {dist} from '../global/statistics.mjs';
import {strategies} from '../global/policy.mjs';
import {digest} from './observe.mjs';
const sum=(xs,f=x=>x)=>xs.reduce((v,x)=>v+(f(x)??0),0);
const mean=xs=>xs.length?sum(xs)/xs.length:null;
const load=async(mode,strategy,count)=>gunzipSync(await readFile(`artifacts/core-v2/${mode}-${strategy}-1-${count}.jsonl.gz`)).toString().trim().split('\n').map(line=>{
 const r=JSON.parse(line),owned=new Set(r.core.cards.map(c=>c.id));
 const actualFunction={sister:'score',priest:'score',oracle:'score','old-patrol':'banish','old-noble':'discard','old-charlatan':'resistance','old-gentleman':'identityShuffle'};
 for(const c of r.core.cards){c.engineEffect=c.effect;c.effect=actualFunction[c.definition]??c.effect;}
 for(const n of r.core.nights){
  n.playerKillThreat=0;n.systemKillThreat=0;n.playerBanishThreat=0;n.systemBanishThreat=0;
  for(const e of r.events)if(e.night===n.night&&e.type==='leave'&&e.data.cell.identity==='threat'){
   const kind=e.data.reason==='击杀'?'KillThreat':e.data.reason==='驱逐'?'BanishThreat':null;
   if(kind)n[(owned.has(e.source)?'player':'system')+kind]++;
  }
  n.threatLedgerResidual=n.startThreat+n.netNewThreat-n.killThreat-n.banishThreat-n.protectedThreat-n.remaining;
 }
 return r;
});
const line=(n,label)=>n.result?.lines.find(x=>x.label===label)?.amount??null;
const corr=(xs,ys)=>{const x=mean(xs),y=mean(ys);let xy=0,xx=0,yy=0;for(let i=0;i<xs.length;i++){xy+=(xs[i]-x)*(ys[i]-y);xx+=(xs[i]-x)**2;yy+=(ys[i]-y)**2;}return xx&&yy?xy/Math.sqrt(xx*yy):null;};
const tally=(xs,f)=>{const out={};for(const x of xs)for(const [k,v]of Object.entries(f(x)))out[k]=(out[k]??0)+v;return out;};
function cardTable(runs){
 const groups={};
 for(const r of runs)for(const c of r.core.cards.filter(c=>c.person)){
  const key=c.definition+':'+c.stage;(groups[key]??=[]).push(c);
 }
 return Object.entries(groups).map(([key,cs])=>({key,name:cs[0].name,stage:cs[0].stage,effect:cs[0].effect,n:cs.length,
  drawn:cs.filter(c=>c.draws.length).length,used:cs.filter(c=>c.uses.length).length,effective:cs.filter(c=>c.contributions.length).length,
  firstDrawDelay:dist(cs.filter(c=>c.draws.length).map(c=>c.draws[0].tick-((c.acquiredNight-1)*6+c.acquiredRound-1))),
  reasons:{notDrawn:cs.filter(c=>!c.draws.length).length,drawnNeverLegal:cs.filter(c=>c.draws.length&&!c.uses.length&&!c.legalDecisions).length,
   drawnLegalNotUsed:cs.filter(c=>c.draws.length&&!c.uses.length&&c.legalDecisions).length,usedNoMeasuredContribution:cs.filter(c=>c.uses.length&&!c.contributions.length).length},
  illegalReasons:tally(cs,c=>c.illegalReasons),sample:cs.length<30?'Sample too small / 样本不足':'Descriptive only; not causal card strength'}));
}
function aggregate(runs){
 const nights=[];
 for(let night=1;night<=5;night++){
  const ns=runs.flatMap(r=>r.core.nights.filter(n=>n.night===night)),cs=runs.flatMap(r=>r.core.cards),den=ns.length;
  const fields=['startThreat','confirmed','convertedToThreat','convertedFromThreat','netNewThreat','killThreat','killSafe','banishThreat','banishSafe','protectedThreat','remaining',
   'newCards','draws','uses','startDeck','endDeck','endHealth','decisions','readyButDeferred','readyAtEnd','multiUses','multiNominalSlots','multiActualKills','resistanceBlocks',
   'playerKillThreat','systemKillThreat','playerBanishThreat','systemBanishThreat','threatLedgerResidual'];
  const row={night,reached:den,failed:ns.filter(n=>n.failed).length,metrics:Object.fromEntries(fields.map(k=>[k,dist(ns.map(n=>n[k]))])),
   score:dist(ns.map(n=>n.result?.score)),scoreParts:{kill:dist(ns.map(n=>n.killPoints)),recruit:dist(ns.map(n=>n.recruitPoints)),directCard:dist(ns.map(n=>n.directCardPoints)),otherAction:dist(ns.map(n=>n.otherActionPoints))},
   scoreLabels:tally(ns,n=>n.awardLabels),reasons:tally(ns,n=>n.reasonAtEnd),
   functions:{},stages:{},cardDrawIntervals:{},
   killSupply:{acquired:cs.filter(c=>c.effect==='kill'&&c.acquiredNight===night).length,
    owned:dist(ns.map(n=>n.killOwnedIds.length)),drawn:dist(ns.map(n=>n.killDrawIds.length)),used:dist(ns.map(n=>n.killUseIds.length)),covered:dist(ns.map(n=>n.killCoveredIds.length)),
    noOwnedRunNights:ns.filter(n=>!n.killOwnedIds.length).length,ownedButNotDrawn:ns.filter(n=>n.killOwnedIds.length&&!n.killDrawIds.length).length},
   uniqueDrawn:dist(ns.map(n=>n.drawnIds.length)),uniqueUsed:dist(ns.map(n=>n.usedIds.length)),
   deckVersusKillCorrelation:corr(ns.map(n=>n.startDeck),ns.map(n=>n.killThreat)),
   deckVersusHandlingCorrelation:corr(ns.map(n=>n.startDeck),ns.map(n=>n.killThreat+n.banishThreat+n.protectedThreat)),
   processedPerDraw:sum(ns,n=>n.killThreat+n.banishThreat+n.protectedThreat)/Math.max(1,sum(ns,n=>n.draws))};
  for(const label of ['保护结算','活动威胁生还','剩余钟声','剩余生命','清场奖励'])row.scoreParts[label]=dist(ns.map(n=>line(n,label)));
  for(const effect of new Set(cs.map(c=>c.effect))){
   const relevant=cs.filter(c=>c.effect===effect),draws=relevant.flatMap(c=>c.draws.filter(x=>x.night===night));
   row.functions[effect]={draws:draws.length,uses:sum(relevant,c=>c.uses.filter(x=>x.night===night).length),contributions:tally(relevant,c=>{
    const out={};for(const x of c.contributions.filter(x=>x.night===night))out[x.kind]=(out[x.kind]??0)+1;return out;
   })};
   row.cardDrawIntervals[effect]=dist(relevant.flatMap(c=>c.draws.map((d,i)=>i&&d.night===night?d.tick-c.draws[i-1].tick:null)));
  }
  for(const stage of [1,2,3]){
   const acquired=cs.filter(c=>c.person&&c.stage===stage&&c.acquiredNight===night);
   row.stages[stage]={acquired:acquired.length,drawnByHorizon:acquired.filter(c=>c.draws.length).length,usedByHorizon:acquired.filter(c=>c.uses.length).length,effectiveByHorizon:acquired.filter(c=>c.contributions.length).length,
    effectiveSameNight:acquired.filter(c=>c.contributions.some(x=>x.night===night)).length};
  }
  nights.push(row);
 }
 return {n:runs.length,failed:runs.filter(r=>r.outcome==='failed').length,completed:runs.filter(r=>r.core.nights[4]?.completed).length,score:dist(runs.map(r=>r.settledScore)),
  capHits:sum(runs,r=>r.capHits),capRestricted:sum(runs,r=>sum(r.global.nights,n=>n.capRestricted)),nights,cards:cardTable(runs)};
}
function paired(a,b){
 const rows=a.map((r,i)=>{const s=b[i];assert.equal(r.seed,s.seed);assert.equal(r.initialHash,s.initialHash);
  const firstDiff=(x,y)=>{const i=x.findIndex((v,i)=>v!==y[i]);return i>=0?i:x.length!==y.length?Math.min(x.length,y.length):null;};
  return {seed:r.seed,initialHash:r.initialHash,baseline:r.settledScore,variant:s.settledScore,scoreDelta:s.settledScore-r.settledScore,
   healthDelta:s.health-r.health,killedDelta:sum(s.core.nights,n=>n.killThreat)-sum(r.core.nights,n=>n.killThreat),
   remainingDelta:sum(s.core.nights,n=>n.remaining)-sum(r.core.nights,n=>n.remaining),
   firstCommandDivergence:firstDiff(r.core.commandHashes,s.core.commandHashes),firstRngIndexDivergence:firstDiff(r.core.rngTimeline,s.core.rngTimeline),
   nights:r.core.nights.map((n,j)=>({night:n.night,scoreDelta:(s.core.nights[j]?.result?.score??0)-(n.result?.score??0),remainingDelta:(s.core.nights[j]?.remaining??0)-n.remaining}))};
 });
 return {n:rows.length,delta:Object.fromEntries(['scoreDelta','healthDelta','killedDelta','remainingDelta'].map(k=>{const xs=rows.map(r=>r[k]),m=mean(xs),se=Math.sqrt(sum(xs,x=>(x-m)**2)/(xs.length-1)/xs.length);return [k,{...dist(xs),mean95Normal:[m-1.96*se,m+1.96*se]}];})),
  improved:rows.filter(r=>r.scoreDelta>0).length,worse:rows.filter(r=>r.scoreDelta<0).length,equal:rows.filter(r=>r.scoreDelta===0).length,
  commandDiverged:rows.filter(r=>r.firstCommandDivergence!==null).length,rngIndexDiverged:rows.filter(r=>r.firstRngIndexDivergence!==null).length,rows};
}
const baseline={},baselineRuns={};
for(const strategy of strategies){const count=strategy==='combined'?200:100;const runs=await load('baseline',strategy,count);baselineRuns[strategy]=runs;baseline[strategy]=aggregate(runs);}
const experiments={};
for(const mode of ['late','fifo','capacity','penalty']){
 const runs=await load(mode,'combined',200);experiments[mode]={...paired(baselineRuns.combined,runs),aggregate:aggregate(runs)};
 for(const r of runs){assert.equal(r.truncated,false);assert.equal(r.core.commandHashes.length,r.steps);assert.equal(r.settledScore,sum(r.core.nights,n=>n.result?.score));for(const n of r.core.nights){assert.equal(n.otherActionPoints,0,'Score attribution residue');assert.equal(n.threatLedgerResidual,0,'Threat ledger residue');}}
 if(mode==='penalty')for(let i=0;i<runs.length;i++){
  assert.deepEqual(runs[i].core.commandHashes,baselineRuns.combined[i].core.commandHashes);
  assert.deepEqual(runs[i].core.rngTimeline,baselineRuns.combined[i].core.rngTimeline);
 }
}
// Exact same-trajectory sensitivity: no behavioral adaptation claim.
const sensitivity={};
for(const strategy of strategies){const runs=baselineRuns[strategy].slice(0,100);
 sensitivity[strategy]={n:runs.length,baseline:dist(runs.map(r=>r.settledScore)),penaltyMinus10:dist(runs.map(r=>r.settledScore+10*sum(r.core.nights,n=>n.remaining))),
  delta:dist(runs.map(r=>10*sum(r.core.nights,n=>n.remaining))),bySeed:runs.map(r=>({seed:r.seed,baseline:r.settledScore,variant:r.settledScore+10*sum(r.core.nights,n=>n.remaining)}))};
}
let validated=0;
for(const runs of Object.values(baselineRuns))for(const r of runs){
 assert.equal(r.truncated,false);assert.equal(r.core.commandHashes.length,r.steps);assert.equal(r.settledScore,sum(r.core.nights,n=>n.result?.score));
 for(const n of r.core.nights){assert.equal(n.otherActionPoints,0);assert.equal(n.remaining,Math.abs(line(n,'活动威胁生还'))/20);assert.equal(n.threatLedgerResidual,0,'Threat ledger residue');}
 validated++;
}
// Keep V1 aggregate unchanged and ensure the repeated baseline is equivalent.
const v1=JSON.parse(await readFile('docs/Global_strategies.json','utf8'));
for(const strategy of strategies)assert.equal(mean(baselineRuns[strategy].slice(0,100).map(r=>r.settledScore)),v1.strategies[strategy].score.mean);
const matrix=JSON.parse(await readFile('docs/Card_Function_Matrix.json','utf8'));
const supply={stages:{},cards:matrix.cards.map(c=>({id:c.Id,name:c.Character,stage:c.Stage,primary:c.PrimaryFunction,secondary:c.SecondaryFunction,
 trigger:c.Trigger,target:c.TargetCondition,cost:c.Cost,timing:c.Timing,changes:c.ReturnValue,limits:c.FailureCondition,
 agentCoverage:['assassin','nomad','cartographer','judge','reporter','dispatcher'].includes(c.Id)?'测试能力不足：复杂组合/交换/精简/牌序仅部分覆盖':'基本事件覆盖，非最优使用证明',
 repeatedScore:c.Id==='sister'&&c.Stage!=='Base'?'Confirmed with repeatable draw engine':c.PrimaryFunction==='score'?'Conditional source; no independent loop proof':null}))};
for(const stage of ['Base','R1','R2']){
 const rows=matrix.cards.filter(c=>c.Stage===stage);supply.stages[stage]={primary:tally(rows,c=>({[c.PrimaryFunction]:1})),
  directKill:rows.filter(c=>c.PrimaryFunction==='kill').map(c=>({id:c.Id,name:c.Character,condition:c.TargetCondition,timing:c.Timing})),
  triggered:rows.filter(c=>c.Executable.trigger).length,identityRestricted:rows.filter(c=>['safe','threat','known','unknown'].includes(c.Executable.target)).length,
  colorOrClueRestricted:rows.filter(c=>c.Executable.targetColor||c.Executable.clueAbove!==undefined||c.Executable.clueBelow!==undefined).length};
}
const search=JSON.parse(await readFile('docs/Core_V2_Loop_Search.json','utf8'));
const searchPairs=search.seeds.map(s=>{const b=baselineRuns.combined.find(r=>r.seed===s.seed);assert.equal(s.initialHash,b.initialHash);return {seed:s.seed,initialHash:s.initialHash,baseline:b.settledScore,targeted:s.score,delta:s.score-b.settledScore};});
const loopComparison={n:searchPairs.length,rows:searchPairs,delta:dist(searchPairs.map(r=>r.delta)),qualification:'Bounded construction policy only; infinite repetitions are excluded. Early stopping on a witness makes this unsuitable for estimating score improvement or prevalence.'};
const data={date:'2026-10-17',formalRule:'A1 unchanged',validatedBaselineRuns:validated,totalPairedVariantRuns:800,independentSeedRange:[1,200],baseline,experiments,sensitivity,loopComparison,
 qualification:'Repeated strategies share seeds. RNG index divergence is a sequence diagnostic, not same-state alignment. Contributions are observed gross events, not marginal causal value.'};
await writeFile('docs/Core_V2_Data.json',JSON.stringify(data,null,2));await writeFile('docs/Core_V2_Card_Supply.json',JSON.stringify(supply,null,2));
console.log('Validated',validated,'baseline runs and 800 variant runs; V1 baseline reproduced.');
for(const [mode,e]of Object.entries(experiments))console.log(mode,e.delta.scoreDelta.mean,e.delta.remainingDelta.mean,e.commandDiverged);
