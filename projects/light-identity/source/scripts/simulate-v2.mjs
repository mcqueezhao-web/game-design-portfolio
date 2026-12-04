import {writeFile,mkdir} from 'node:fs/promises';
import {newRun,dispatch,assertInvariants} from '../dist/src/core/engine.js';
import {definition,targetsFor} from '../dist/src/core/queries.js';
const count=Number(process.argv[2]||100);
if(!Number.isInteger(count)||count<1||count>10000)throw Error('请输入1至10000的每策略局数');
const strategies={recruit:{recruit:9,inspect:8,draw:6,protect:4,kill:1},return:{protect:9,banish:9,inspect:8,draw:5,recruit:3},kill:{kill:9,inspect:8,draw:5,recruit:3,protect:2},mixed:{inspect:9,recruit:7,protect:7,kill:6,draw:6}};
const all=[];
for(const [strategy,weights] of Object.entries(strategies)){
 const runs=[];
 for(let seed=1;seed<=count;seed++){
  let s=newRun(seed),steps=0,invalid=0,advancedAt=null;
  const tried=new Set();
  while(!['complete','failed'].includes(s.phase.kind)&&steps<2000){
   const p=s.phase;let command;
   if(p.kind==='choice'){
    if(p.options.includes('action:yes'))command={type:'target',targetId:p.prompt.includes('再次')?'action:no':'action:yes'};
    else if(p.options.includes('action:banish'))command={type:'target',targetId:strategy==='return'?'action:banish':'action:recruit'};
    else if(p.min===0)command={type:'confirmChoice'};
    else command={type:'target',targetId:p.options.find(id=>!p.selected.includes(id))};
   }else if(p.kind==='target'){
    const d=definition(s,p.cardId),options=targetsFor(s,d,p.cardId);
    const rank=id=>{const c=s.board.find(c=>c.id===id);if(!c)return 0;return d.effect==='kill'?(c.known==='threat'?4:c.known==='safe'?-4:0):['protect','recruit'].includes(d.effect)?(c.known==='safe'?4:c.known==='threat'?-4:0):0;};
    const target=options.sort((a,b)=>rank(b)-rank(a))[0];command=target?{type:'target',targetId:target}:{type:'cancel'};
   }else if(p.kind==='discard')command={type:'discard',cardId:s.hand[0]??s.field[0]};
   else if(p.kind==='result')command={type:'continue'};
   else{
    const available=[...s.hand,...s.field.filter(id=>definition(s,id).active&&(definition(s,id).id==='boss'||s.usedField[id]!==s.round))];
    const candidates=available.filter(id=>!tried.has(`${s.night}:${s.round}:${id}`)&&!(s.hand.includes(id)&&s.playBlockedRound===s.round))
     .sort((a,b)=>(weights[definition(s,b).effect]??2)-(weights[definition(s,a).effect]??2));
    command=candidates.length?{type:s.field.includes(candidates[0])?'activate':'play',cardId:candidates[0]}:{type:'endRound'};
    if(command.cardId)tried.add(`${s.night}:${s.round}:${command.cardId}`);
   }
   const result=dispatch(s,command);steps++;
   if(result.error){invalid++;if(!['play','activate'].includes(command.type))throw Error(`${strategy}/${seed}: ${JSON.stringify(command)} ${result.error}`);}
   else{s=result.state;assertInvariants(s);}
   if(advancedAt===null&&Object.values(s.cards).some(c=>(c.version??1)>1))advancedAt=s.night+1;
  }
  runs.push({seed,outcome:s.phase.kind,steps,invalidAttempts:invalid,advancedCardNight:advancedAt,nights:s.diagnostics??[]});
 }
 const summaries=Array.from({length:5},(_,i)=>{
  const nights=runs.flatMap(r=>r.nights.filter(n=>n.night===i+1));
  const mean=f=>nights.length?nights.reduce((sum,n)=>sum+f(n),0)/nights.length:null;
  return {night:i+1,observedRuns:nights.length,averageActualPopulation:mean(n=>n.selected.length),averageCandidates:mean(n=>n.candidates),
   averageLocked:mean(n=>n.locked),averageDead:mean(n=>n.dead),averageWeight:mean(n=>n.averageWeight),
   averageReturn1:mean(n=>n.selected.filter(c=>c.stage===2).length),averageReturn2:mean(n=>n.selected.filter(c=>c.stage===3).length),
   initialThreatDensity:mean(n=>n.selected.length?n.selected.filter(c=>c.identity==='threat').length/n.selected.length:0),
   shortageFraction:mean(n=>Number(n.selected.length<n.populationTarget))};
 });
 all.push({strategy,runs:count,completed:runs.filter(r=>r.outcome==='complete').length,failed:runs.filter(r=>r.outcome==='failed').length,
  truncated:runs.filter(r=>!['complete','failed'].includes(r.outcome)).length,
  averageFirstAdvancedCardNight:(()=>{const n=runs.filter(r=>r.advancedCardNight!==null);return n.length?n.reduce((a,r)=>a+r.advancedCardNight,0)/n.length:null;})(),
  summaries,details:runs});
}
await mkdir('artifacts',{recursive:true});
await writeFile('artifacts/v2-simulation.json',JSON.stringify({label:'情景测试，不代表真人胜率。仅依据公开信息选目标；2000指令为测试截断，不是游戏规则。Combo指标尚未定义，不统计成型时间。',perStrategy:count,strategies:all},null,2));
console.log(JSON.stringify(all.map(({strategy,runs,completed,failed,truncated})=>({strategy,runs,completed,failed,truncated})),null,2));
console.log('报告：artifacts/v2-simulation.json');
