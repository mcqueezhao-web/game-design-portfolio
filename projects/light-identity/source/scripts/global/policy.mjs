import {definition,publicBoard,targetsFor} from '../../dist/src/core/queries.js';
import {personById,cardDefinitions} from '../../dist/src/content/cards.js';
import {describe as baseDescribe,nextCommand as fallback} from '../balance/policy.mjs';
import {inferPublic} from './solver.mjs';
export const strategies=['information','growth','clear','return','fifo','combined'];
export function cardValue(d){
 if(d.timing==='continuous')return -20;
 return ({inspect:8,recruit:9,kill:7,protect:5,draw:8,drawBonus:6,recover:8,mark:5,banish:5,schedule:5,purge:4,swap:3}[d.effect]??3)+(d.version??1)-1+(d.trigger?2:0);
}
const view=s=>inferPublic(publicBoard(s),s.clueMode);
function valueAt(s,c){const p=personById[c.personId];return p?cardValue({...cardDefinitions[p.cardId],version:c.stage??1}):0;}
export function targetScore(s,d,id,strategy,knowledge){
 const c=s.board.find(c=>c.id===id),inf=knowledge??view(s).inferred;
 if(!c){if(!s.cards[id])return -100;const v=cardValue(definition(s,id));return d.effect==='recover'?v+10:['purge','banish','retire'].includes(d.effect)?(v<4?15-v:-100):-100;}
 const identity=c.known??inf[id],v=valueAt(s,c),remaining=6-s.round,held=Object.keys(s.cards).length;
 switch(d.effect){
  case 'inspect':return !c.known?(inf[id]?(strategy==='information'?2:12):25+s.board.filter(b=>b.present&&!b.known&&Math.max(Math.abs(b.x-c.x),Math.abs(b.y-c.y))<=1).length):-100;
  case 'mark':return !c.marked?8+s.board.filter(b=>b.present&&!b.known&&Math.max(Math.abs(b.x-c.x),Math.abs(b.y-c.y))<=1).length:d.id==='tarot'&&!c.known?20:-100;
  case 'recruit':{
   if(identity!=='safe')return -100;
   if(v<0)return -100;
   if(strategy==='return'&&s.night<4&&(c.stage??1)===1&&v>=5)return 1;
   if(strategy==='growth'&&(held>=16&&v<8||s.night===4&&remaining<=1&&v<7))return -100;
   return 20+v+((c.stage??1)>1?8:0)-(strategy==='fifo'?Math.max(0,held-12):0);
  }
  case 'kill':return identity==='threat'?30+(strategy==='clear'?15:0)-(strategy==='return'&&s.night<4?v:0):-100;
  case 'banish':return identity==='threat'?20+(strategy==='return'&&s.night<4?v:0):identity==='safe'&&strategy==='return'&&s.night<4&&(c.stage??1)===1?v+8:-100;
  case 'protect':if(identity!=='safe'||c.protected)return -100;
   // This pilot invests in Base -> R1, then harvests rather than endlessly reinvesting.
   if(strategy==='return'&&s.night<4)return (c.stage??1)===1?25+v:-100;
   return s.round===6?12:strategy==='combined'&&s.night<3&&v>=8&&Object.keys(s.cards).length>=12?15:-100;
  default:return -100;
 }
}
export function describe(s,strategy,ctx={}){
 const base=baseDescribe(s,'rules',ctx),knowledge=view(s);
 const weights={information:{inspect:20,mark:40,recruit:20},growth:{recruit:70,inspect:30},clear:{kill:90,banish:60,inspect:25},return:{protect:80,banish:55,recruit:10,inspect:35},fifo:{draw:45,recover:50,schedule:60,inspect:30,recruit:30},combined:{kill:50,recruit:40,inspect:30,protect:25}}[strategy]??{};
 for(const a of base.actions){const d=a.d;let v=-100;
  if(a.legal&&(ctx.uses?.[a.id]??0)<4){
   if(!a.field&&['field','continuous'].includes(d.timing))v=d.timing==='field'?22:-100;
   else if(d.effect==='draw')v=s.draw.length+s.discard.length?35:-100;
   else if(d.effect==='drawBonus')v=s.round<6||s.night<4?25:-100;
   else if(d.effect==='schedule')v=d.id==='artisan'&&s.hand.length>1?25:d.id==='dispatcher'&&s.draw.length>1&&['fifo','combined'].includes(strategy)?20:d.id==='judge'&&s.hand.some(id=>cardValue(definition(s,id))<5)?15:-100;
   else v=Math.max(-100,...a.targets.map(id=>targetScore(s,d,id,strategy,knowledge.inferred)));
   if(v>0)v+=weights[d.effect]??0;
  }
  a.value=v;
 }
 return {...base,knowledge,actionable:base.actions.some(a=>a.value>0),growth:base.actions.some(a=>a.value>0&&a.effect==='recruit')};
}
export function orderCards(s,ids,strategy){
 // Bounded next-draw heuristic; no hidden deck or future RNG is consulted.
 if(!['fifo','combined'].includes(strategy))return [...ids];
 const rank=id=>{const d=definition(s,id);return (d.effect==='inspect'?30:d.effect==='recruit'?29:d.effect==='draw'?25:d.effect==='kill'?20:cardValue(d));};
 return [...ids].sort((a,b)=>rank(b)-rank(a)||a.localeCompare(b));
}
export function nextCommand(s,strategy,ctx={},description){
 const p=s.phase,knowledge=description?.knowledge??view(s);
 if(p.kind==='discard')return {type:'discard',cardId:orderCards(s,[...s.hand,...(p.intent==='night'?s.field:[])],strategy)[0]};
 if(p.kind==='playing'){
  const d=description??describe(s,strategy,ctx),best=d.actions.filter(a=>a.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id))[0];
  return best&&(ctx.actions??0)<80?{type:best.field?'activate':'play',cardId:best.id}:{type:'endRound'};
 }
 const rank=(d,ids)=>ids.map(id=>({id,v:targetScore(s,d,id,strategy,knowledge.inferred)})).sort((a,b)=>b.v-a.v||a.id.localeCompare(b.id));
 if(p.kind==='target'){const d=definition(s,p.cardId),r=rank(d,targetsFor(s,d,p.cardId));return r[0]?.v>0?{type:'target',targetId:r[0].id}:{type:'cancel'};}
 if(p.kind==='choice'){
  const ids=p.options.filter(id=>!p.selected.includes(id)),t=p.task,d=t.ability;
  if(ids.includes('action:no')){
   const useful=d&&(d.effect==='draw'||d.id==='messenger'||(d.scoreBonus??0)>0||rank(d,targetsFor(s,d,t.source)).some(x=>x.v>0));
   return {type:'target',targetId:useful?'action:yes':'action:no'};
  }
  if(ids.includes('action:recruit'))return {type:'target',targetId:strategy==='return'&&s.night<4?'action:banish':'action:recruit'};
  if(['reorderDraw','exchangeDrawPrompt'].includes(t.kind))return {type:'target',targetId:orderCards(s,ids,'fifo')[0]};
  if(['discardSelected','discardScore','payCost','judgeDraw','purgeApply'].includes(t.kind)){
   const sorted=[...ids].sort((a,b)=>cardValue(definition(s,a))-cardValue(definition(s,b))||a.localeCompare(b));
   if(p.selected.length>=p.min&&(!sorted.length||cardValue(definition(s,sorted[0]))>=5)&&['judgeDraw','purgeApply'].includes(t.kind))return {type:'confirmChoice'};
   return {type:'target',targetId:sorted[0]};
  }
  let r;
  if(t.kind==='applyMany'&&d)r=rank(d,ids);
  else if(['markMany','pairMark','pairSecond','neighbors'].includes(t.kind))r=rank({effect:'mark'},ids);
  else if(t.kind==='killMany')r=rank({effect:'kill'},ids);
  if(r){if(p.selected.length>=p.min&&(!r.length||r[0].v<0))return {type:'confirmChoice'};return {type:'target',targetId:r[0]?.id??ids[0]};}
 }
 return fallback(s,'rules',ctx,description);
}
