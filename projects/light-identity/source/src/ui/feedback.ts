import {icon} from './icons.js';
import type {ActionFeedback} from '../core/types.js';
const glyphs={kill:'kw-kill',recruit:'kw-recruit',banish:'kw-banish',protect:'shield',inspect:'kw-inspect',mark:'kw-mark',arrival:'kw-arrival',retire:'kw-retire',risk:'warning'};
const labels={kill:'击杀',recruit:'招募',banish:'驱逐',protect:'保护',inspect:'查验',mark:'标记',arrival:'登场',retire:'退役',risk:'持续风险'};
export function captureTargets():Map<string,DOMRect>{
 const result=new Map<string,DOMRect>();
 document.querySelectorAll<HTMLElement>('[data-cell],[data-card]').forEach(el=>{const id=el.dataset.cell??el.dataset.card!;if(!result.has(id))result.set(id,el.getBoundingClientRect());});return result;
}
export function playFeedback(events:ActionFeedback[],before:Map<string,DOMRect>,animations:boolean):void {
 const after=captureTargets();
 events.forEach((e,i)=>{
  const box=before.get(e.target)??after.get(e.target);if(!box)return;
  const el=document.createElement('div');el.className=`prototype-fx fx-${e.kind} ${animations?'':'still'}`;
  el.style.left=`${Math.max(45,Math.min(innerWidth-100,box.x+box.width/2))}px`;
  el.style.top=`${Math.max(60,Math.min(innerHeight-70,box.y+box.height/2))}px`;
  el.style.animationDelay=`${Math.min(i*50,300)}ms`;
  el.innerHTML=`${icon(e.detail?'warning':glyphs[e.kind])}<strong>${labels[e.kind]}</strong>`;
  const source=document.createElement('small');source.textContent=e.source;el.append(source);
  if(e.detail){const description=document.createElement('small');description.textContent=e.detail;el.append(description);}el.setAttribute('aria-label',`${e.source}：${labels[e.kind]} ${e.name}`);
  document.body.append(el);setTimeout(()=>el.remove(),animations?1250:650);
 });
}
