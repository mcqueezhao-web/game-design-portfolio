import {dispatch} from '../core/engine.js';
import {definition,legalTargets} from '../core/queries.js';
import type {RunState,Command} from '../core/types.js';
interface DragOptions {state:()=>RunState;send:(c:Command)=>void;close:()=>void;toast:(s:string)=>void;enabled:()=>boolean;}
/** Pointer drag previews a cloned command result. Real state is committed only on valid release. */
export function installCardDrag(root:HTMLElement,o:DragOptions):void {
 let gesture:{id:string;x:number;y:number;active:boolean;ghost?:HTMLElement;origin:DOMRect;preview?:RunState;error?:string;discard:boolean}|null=null;
 let blockClick=false;
 const clean=()=>{document.querySelectorAll('.drag-legal,.drag-illegal,.drag-hover,.range-preview,.clue-preview').forEach(e=>e.classList.remove('drag-legal','drag-illegal','drag-hover','range-preview','clue-preview'));document.querySelector('.use-threshold')?.remove();document.body.classList.remove('casting');};
 const reset=(bounce=false)=>{const g=gesture;gesture=null;clean();if(g?.ghost){if(bounce){g.ghost.classList.add('returning');g.ghost.style.left=g.origin.x+'px';g.ghost.style.top=g.origin.y+'px';setTimeout(()=>g.ghost?.remove(),180);}else g.ghost.remove();}};
 const hit=(x:number,y:number)=>document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-cell],[data-card],[data-drop-discard]');
 const options=()=>{const s=gesture?.preview;if(!s)return [];return s.phase.kind==='choice'?s.phase.options:s.phase.kind==='target'?legalTargets(s,s.phase.cardId):[];};
 root.addEventListener('dragstart',e=>e.preventDefault());
 root.addEventListener('pointerdown',e=>{
  if(e.button!==0||!o.enabled())return;
  const card=(e.target as Element).closest<HTMLElement>('[data-context="hand"]');if(!card)return;
  const s=o.state();if(s.phase.kind!=='playing'&&s.phase.kind!=='discard')return;
  gesture={id:card.dataset.card!,x:e.clientX,y:e.clientY,active:false,origin:card.getBoundingClientRect(),discard:s.phase.kind==='discard'};
 });
 document.addEventListener('pointermove',e=>{
  const g=gesture;if(!g)return;
  if(!g.active&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<7)return;
  if(!g.active){
   g.active=true;o.close();document.body.classList.add('casting');
   const source=root.querySelector<HTMLElement>(`[data-context="hand"][data-card="${g.id}"]`)!;
   g.ghost=source.cloneNode(true) as HTMLElement;g.ghost.removeAttribute('data-card');g.ghost.className+=' drag-ghost';g.ghost.setAttribute('aria-hidden','true');document.body.append(g.ghost);
   if(!g.discard){const result=dispatch(o.state(),{type:'play',cardId:g.id});g.preview=result.state;g.error=result.error;}
   const legal=new Set(options());root.querySelectorAll<HTMLElement>('[data-cell],[data-card]').forEach(el=>{const id=el.dataset.cell??el.dataset.card!;if(id!==g.id){el.classList.toggle('drag-legal',legal.has(id));el.classList.toggle('drag-illegal',legal.size>0&&!legal.has(id));}});
   const zone=document.createElement('div');zone.className='use-threshold';zone.textContent=g.error??(g.discard?'拖入弃牌区后松手':legal.size?'拖到高亮目标后松手 · Esc 取消':'拖离手牌至棋盘 / 站场区后松手使用');document.body.append(zone);
  }
  e.preventDefault();g.ghost!.style.left=(e.clientX+18)+'px';g.ghost!.style.top=(e.clientY-80)+'px';
  root.querySelectorAll('.drag-hover,.range-preview,.clue-preview').forEach(el=>el.classList.remove('drag-hover','range-preview','clue-preview'));
  const target=hit(e.clientX,e.clientY),id=target?.dataset.cell??target?.dataset.card;
  if(id&&options().includes(id)){
   target!.classList.add('drag-hover');
   const s=o.state(),c=s.board.find(c=>c.id===id),d=definition(s,g.id);
   if(c&&(d.neighborCount||d.id==='survey'||d.swapAdjacent||d.id==='diviner'))s.board.filter(n=>n.present&&Math.abs(n.x-c.x)+Math.abs(n.y-c.y)===1).forEach(n=>root.querySelector(`[data-cell="${n.id}"]`)?.classList.add('range-preview'));
  }
 });
 document.addEventListener('pointerup',e=>{
  const g=gesture;if(!g)return;if(!g.active){gesture=null;return;}
  blockClick=true;setTimeout(()=>blockClick=false,0);
  const target=hit(e.clientX,e.clientY),id=target?.dataset.cell??target?.dataset.card;
  if(g.error){const error=g.error;reset(true);o.toast(error);return;}
  if(g.discard){const valid=!!target?.hasAttribute('data-drop-discard');reset(!valid);if(valid)o.send({type:'discard',cardId:g.id});else o.toast('请拖入弃牌区；卡牌已回到手牌。');return;}
  const legal=options(),preview=g.preview!,hand=root.querySelector('.hand-panel')!.getBoundingClientRect();
  const within=e.clientY<hand.top+12&&e.clientY>root.getBoundingClientRect().top&&!!document.elementFromPoint(e.clientX,e.clientY)?.closest('.board-viewport,.table-field');
  const ownedChoice=legal.length>0&&legal.every(id=>!!preview.cards[id]);
  const validTarget=!!id&&legal.includes(id);
  const free=preview.phase.kind!=='target'&&(legal.length===0||ownedChoice);
  if(validTarget||(free&&within)){
   reset();o.send({type:'play',cardId:g.id});if(validTarget)o.send({type:'target',targetId:id!});
  }else{reset(true);o.toast('目标不合法或未进入施放区域，卡牌已回到手牌。');}
 });
 root.addEventListener('click',e=>{if(blockClick){e.preventDefault();e.stopImmediatePropagation();}},true);
 document.addEventListener('pointercancel',()=>reset(true));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&gesture?.active){e.preventDefault();e.stopImmediatePropagation();reset(true);}},true);
 window.addEventListener('blur',()=>reset(true));
}
