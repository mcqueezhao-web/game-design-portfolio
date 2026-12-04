import assert from 'node:assert/strict';
import { newRun,dispatch,addCard,assertInvariants } from '../dist/src/core/engine.js';
import { people,cardDefinitions } from '../dist/src/content/cards.js';
export function act(s,c){const r=dispatch(s,c);assert.equal(r.error,undefined,JSON.stringify(c)+': '+r.error);assertInvariants(r.state);return r.state;}
export function drain(s,accept=false){
 let steps=0;
 while(s.phase.kind==='choice'){
  if(++steps>500)throw Error('choice loop: '+s.phase.prompt);
  const p=s.phase;
  if(p.options.includes('action:yes'))s=act(s,{type:'target',targetId:accept&&!p.prompt.includes('再次')?'action:yes':'action:no'});
  else if(p.min===0)s=act(s,{type:'confirmChoice'});
  else s=act(s,{type:'target',targetId:p.options.find(id=>!p.selected.includes(id))});
 }
 return s;
}
export function discard(s){let n=0;while(s.phase.kind==='discard'){if(++n>500)throw Error('discard loop');s=act(s,{type:'discard',cardId:s.hand[0]??s.field[0]});s=drain(s);}return s;}
export function fixture(defs=[],seed=42){
 const s=newRun(seed);
 Object.assign(s,{cards:{},hand:[],draw:[],discard:[],field:[],tasks:[],resolving:null,phase:{kind:'playing'},
  health:3,maxHealth:3,score:0,misKills:0,kills:0,usedField:{},guardRound:{},blocks:0,triggerCounts:{},
  drawEvents:0,pendingDrawBonus:0,lastPlayedColor:undefined,playBlockedRound:undefined,nightProtection:0,commands:[],log:[]});
 for(const p of people)s.history[p.id]={dead:false,exits:0,missed:0,tags:[],stage:1,nextStage:1};
 const plain=people.filter(p=>!cardDefinitions[p.cardId].deathrattle);
 s.board=Array.from({length:16},(_,i)=>({id:`cell-${i%4}-${Math.floor(i/4)}`,x:i%4,y:Math.floor(i/4),
  personId:i<12?plain[i].id:'',identity:i<12?'safe':null,known:null,present:i<12,marked:false,protected:false,leaveReason:null,stage:1,resistance:0}));
 for(const entry of defs){const [id,version]=Array.isArray(entry)?entry:[entry,1];s.hand.push(addCard(s,id,undefined,version));}
 return s;
}
export function putField(s,id,version=1){const card=addCard(s,id,undefined,version);s.field.push(card);return card;}
export function play(s,id,target){const card=s.hand.find(c=>s.cards[c].definitionId===id);s=act(s,{type:'play',cardId:card});if(target&&s.phase.kind==='target')s=act(s,{type:'target',targetId:target});return s;}
