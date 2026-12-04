import {defFor,colorNames} from '../content/cards.js';
import {stageAbility,stageAbilities} from '../content/progression.js';
import {portrait} from './icons.js';
import {shortEffect,timingLabel,stageBadge,rarityBadge} from './card-copy.js';
import type {Stage} from '../core/types.js';
import {r6RarityOf,r6StageDefinitions} from '../content/cards-r6.js';
import {catalogModeNow} from '../content/cards.js';
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const stageNames=['','基础','回归1','回归2'];
export interface DetailModel {baseId:string;actual:Stage;viewed:Stage;name:string;context:string;fieldId?:string;}
export function detailPanel(d:DetailModel):string {
 const base=defFor(d.baseId)!;
 const threeStages=catalogModeNow()==='r6'?!!r6StageDefinitions[d.baseId]:!!stageAbilities[d.baseId];
 const stages:Stage[]=threeStages?[1,2,3]:[1];
 return `<div class="detail-backdrop" data-dismiss="detail"><section class="detail-modal" role="dialog" aria-modal="true" aria-label="${esc(d.name)}卡牌详情">
 <button class="close" data-close-detail aria-label="关闭卡牌详情">×</button>
 <header><small>${esc(d.context)}</small><h2>${esc(d.name)}</h2><p class="stage-status">当前阶段：<b>${stageNames[d.actual]} · CURRENT</b><span>正在查看：<b data-view-label>${stageNames[d.viewed]}</b></span></p></header>
 <div class="stage-tabs" role="tablist" aria-label="查看阶段">${stages.map(n=>`<button role="tab" data-view-stage="${n}" aria-selected="${n===d.viewed}">${stageNames[n]}${n===d.actual?' · 当前':''}</button>`).join('')}</div>
 <div class="stage-fan ${stages.length===1?'single-stage':''}">${stages.map(n=>{
  const ability=stageAbility(base,n);
  return `<article class="stage-card ${ability.color} ${n===d.viewed?'viewing':''} ${n===d.actual?'actual':''}" data-stage="${n}" tabindex="0" style="--stage:${n-2}" aria-label="${stageNames[n]}${n===d.actual?'，当前实际阶段':''}">
   <div class="stage-card-heading"><strong>${stageNames[n]} ${stageBadge(n)}</strong>${n===d.actual?'<span class="current-badge">CURRENT · 当前</span>':''}${rarityBadge(catalogModeNow()==='r6'?r6RarityOf[d.baseId]:undefined)}</div>
   <div class="illustration-slot">${portrait(d.name)}<small>ILLUSTRATION · 1:1</small></div>
   <div class="detail-copy"><span class="type-label">${colorNames[ability.color]} · ${timingLabel(ability)}</span><h3>${esc(d.name)}</h3><div class="effect-summary">${shortEffect(ability,true)}</div></div>
  </article>`;
 }).join('')}</div>
 ${d.fieldId?`<button class="primary" data-field-activate="${d.fieldId}">发动站场能力 / 按当前阶段操作</button>`:''}
 <p class="detail-hint">悬停或点击阶段卡查看 · 查看不会改变真实阶段 · Esc 关闭</p></section></div>`;
}
export function selectDetailStage(host:Element,d:DetailModel,n:Stage):void {
 d.viewed=n;
 host.querySelectorAll<HTMLElement>('[data-stage]').forEach(el=>el.classList.toggle('viewing',Number(el.dataset.stage)===n));
 host.querySelectorAll<HTMLElement>('[data-view-stage]').forEach(el=>el.setAttribute('aria-selected',String(Number(el.dataset.viewStage)===n)));
 const label=host.querySelector('[data-view-label]');if(label)label.textContent=stageNames[n]!;
}
