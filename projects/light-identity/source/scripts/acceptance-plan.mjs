// Internal test planner has oracle knowledge to exercise successful UI paths.
// It is never bundled with the game or exposed to players; it does not measure balance.
import { newRun,dispatch } from '../dist/src/core/engine.js';
import { definition,legalTargets } from '../dist/src/core/queries.js';
import { personById } from '../dist/src/content/cards.js';
import { rules } from '../dist/src/config/rules.js';
export function planRun(seed){
 let s=newRun(seed);const commands=[];let moves=0,schedules=new Set();
 const apply=c=>{const r=dispatch(s,c);if(r.error)throw new Error(r.error);commands.push(c);s=r.state;};
 while(moves++<600){
  const p=s.phase;
  if(p.kind==='failed'||p.kind==='complete')return {state:s,commands};
  if(p.kind==='result'){apply({type:'continue'});continue;}
  if(p.kind==='growth'){apply({type:'grow',choice:'round'});continue;}
  if(p.kind==='discard'){apply({type:'discard',cardId:s.hand[0]});continue;}
  if(p.kind==='retire'){
   const old=Object.keys(s.cards).filter(id=>id!==p.newCardId);
   apply({type:'retire',cardId:old.find(id=>definition(s,id).effect==='mark')??old[0]});continue;
  }
  if(p.kind!=='playing')throw new Error('Unexpected planner phase');
  const projected=s.score+s.board.filter(c=>c.present&&c.protected&&c.identity==='safe').length*6+s.health*10+(s.maxRounds-s.round)*10-s.board.filter(c=>c.present&&c.identity==='threat').length*12+(s.board.every(c=>!c.present||c.identity==='safe')?20:0);
  if(projected>=rules.nights[s.night].targetScore){apply({type:'endNight'});continue;}
  let candidate;
  for(const effect of ['protect','kill','inspect','recruit','banish','mark','schedule']){
   for(const id of s.hand){
    const d=definition(s,id);if(d.effect!==effect)continue;
    const value=c=>({hunter:10,prophet:8,investigator:8,councillor:7,messenger:5,community:6,detective:4,dispatch:2,patrol:1,assistant:1,peace:2,recruitment:4}[personById[c.personId].cardId]??3);
    const targets=legalTargets(s,id);
    if(effect==='recruit')targets.sort((a,b)=>value(s.board.find(c=>c.id===b))-value(s.board.find(c=>c.id===a)));
    if(effect==='protect')targets.sort((a,b)=>value(s.board.find(c=>c.id===a))-value(s.board.find(c=>c.id===b)));
    const chosen=effect==='schedule'?(!schedules.has(`${s.night}-${s.round}`)?targets.find(t=>definition(s,t).effect==='mark')??targets[0]:undefined):targets.find(t=>{
     const c=s.board.find(c=>c.id===t);
     if(effect==='protect'||effect==='recruit')return c.identity==='safe';
     if(effect==='kill'||effect==='banish')return c.identity==='threat';
     if(effect==='inspect')return c.identity==='threat'&&c.known===null;
     return true;
    });
    if(chosen){candidate={id,target:chosen};break;}
   }
   if(candidate)break;
  }
  if(candidate){if(definition(s,candidate.id).effect==='schedule')schedules.add(`${s.night}-${s.round}`);apply({type:'play',cardId:candidate.id});apply({type:'target',targetId:candidate.target});}
  else apply({type:'endRound'});
 }
 throw new Error('Planner exceeded operation limit');
}
if(process.argv[1]?.endsWith('acceptance-plan.mjs')){
 const results=Array.from({length:100},(_,i)=>planRun(i+1));
 const winner=results.find(r=>r.state.phase.kind==='complete');
 console.log(JSON.stringify({seeds:100,complete:results.filter(r=>r.state.phase.kind==='complete').length,exampleSeed:winner?.state.seed,exampleResults:winner?.state.results},null,2));
}
