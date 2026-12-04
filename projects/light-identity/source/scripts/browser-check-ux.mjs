import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {legalTargets} from '../dist/src/core/queries.js';
import {personById,cardDefinitions} from '../dist/src/content/cards.js';
const require=createRequire(import.meta.url),{chromium}=require(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
await mkdir('artifacts',{recursive:true});let model;
const waitOpening=()=>page.waitForFunction(()=>!document.querySelector('[data-action="advance-opening"]'));
function reduce(c){const r=dispatch(model,c);assert.equal(r.error,undefined,JSON.stringify(c));model=r.state;}
async function command(c){
 await waitOpening();
 const r=dispatch(model,c);assert.equal(r.error,undefined,JSON.stringify(c));
 if(c.type==='play')await page.locator(`.hand-cards [data-card="${c.cardId}"]`).click();
 else if(c.type==='activate')await page.locator(`[data-activate="${c.cardId}"]`).click();
 else if(c.type==='target'){
  if(c.targetId.startsWith('action:'))await page.locator(`[data-choice="${c.targetId}"]`).click();
  else if(c.targetId.startsWith('cell-'))await page.locator(`[data-cell="${c.targetId}"]`).click();
  else{const modal=page.locator(`.queue-modal [data-card="${c.targetId}"]`);await (await modal.count()?modal:page.locator(`[data-card="${c.targetId}"]`).first()).click();}
 }else if(c.type==='confirmChoice')await page.locator('[data-action="confirm-choice"]').last().click();
 else if(c.type==='discard')await page.locator(`[data-card="${c.cardId}"]`).first().click();
 else if(c.type==='endNight'){page.once('dialog',d=>d.accept());await page.locator('[data-action="night"]').click();}
 else await page.locator(`[data-action="${{endRound:'round',continue:'continue',cancel:'cancel'}[c.type]}"]`).click();
 model=r.state;assert.deepEqual(errors,[]);
}
async function pending(){
 for(let i=0;i<200;i++){
  await waitOpening();const p=model.phase;
  if(p.kind==='choice')await command(p.options.includes('action:no')?{type:'target',targetId:'action:no'}:p.min===0?{type:'confirmChoice'}:{type:'target',targetId:p.options.find(id=>!p.selected.includes(id))});
  else if(p.kind==='discard')await command({type:'discard',cardId:model.hand[0]??model.field[0]});else return;
 }throw Error('Pending did not terminate');
}
async function start(seed){
 await page.goto('http://127.0.0.1:4173');await page.locator('#seed-input').fill(String(seed));await page.locator('[data-action="start"]').click();model=newRun(seed);
 assert.ok(await page.locator('.opening-banner').count());assert.ok(await page.locator('[data-action="round"]').isDisabled());
 await pending();
}
async function drag(id,x,y){
 const card=page.locator(`.hand-cards [data-card="${id}"]`),b=await card.boundingBox();
 await card.hover();const stable=await card.boundingBox();await page.mouse.move(stable.x+stable.width/2,stable.y+30);await page.mouse.down();await page.mouse.move(x,y,{steps:12});
}
try{
 await start(42);
 assert.equal(await page.locator('.clock-track>span').count(),6);
 const dims=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,height:innerHeight,bottom:Math.max(...Array.from(document.querySelectorAll('.fan-slot')).map(e=>e.getBoundingClientRect().bottom))}));
 assert.ok(dims.scroll<=dims.width);assert.ok(dims.bottom<=dims.height+3,JSON.stringify(dims));
 for(const action of ['settings','help','logs','draw-queue','discard-queue']){
  await page.locator(`[data-action="${action}"]`).click();assert.ok(await page.locator('.modal .close').count());await page.keyboard.press('Escape');assert.equal(await page.locator('.modal-backdrop').count(),0);
 }
 const first=page.locator('.board-cell.occupied').first();
 await page.locator('[data-pen="safe"]').click();await first.click();assert.ok(await page.locator('.guess-note').count());await page.locator('[data-pen="off"]').click();
 await first.click();assert.equal(await page.locator('.stage-card').count(),3);
 assert.deepEqual(await page.locator('.stage-card-heading>strong').allTextContents(),['基础 ','回归1 R1','回归2 R2']);
 assert.equal(await page.locator('.stage-card.viewing').getAttribute('data-stage'),'1');
 const slot=await page.locator('.stage-card.viewing .illustration-slot').boundingBox();assert.ok(Math.abs(slot.width-slot.height)<2);
 await page.locator('[data-view-stage="3"]').click();assert.equal(await page.locator('.stage-card.viewing').getAttribute('data-stage'),'3');assert.equal(await page.locator('.stage-card.actual').getAttribute('data-stage'),'1');
 await page.locator('.stage-card[data-stage="2"]').hover({position:{x:150,y:30}});assert.equal(await page.locator('.stage-card.viewing').getAttribute('data-stage'),'2');
 const keyword=page.locator('.stage-card.viewing [data-keyword]').first();await keyword.click();assert.equal(await page.locator('.keyword-explanation').count(),1);await page.locator('[data-close-keyword]').click();assert.equal(await page.locator('.keyword-explanation').count(),0);assert.equal(await page.locator('.detail-modal').count(),1);
 await keyword.click();await page.keyboard.press('Escape');assert.equal(await page.locator('.detail-modal').count(),1);await page.keyboard.press('Escape');assert.equal(await page.locator('.detail-modal').count(),0);
 await first.click();assert.equal(await page.locator('.stage-card.viewing').getAttribute('data-stage'),'1');await page.locator('[data-close-detail]').click();
 await page.locator('[data-action="expand-hand"]').click();assert.ok(await page.locator('.expanded-hand').count());
 const survey=model.hand.find(id=>model.cards[id].definitionId==='survey');assert.ok(survey);
 await drag(survey,15,80);assert.equal(await page.locator('.drag-ghost').count(),1);await page.mouse.up();assert.ok(await page.locator(`[data-card="${survey}"]`).count());assert.equal(await page.locator('[data-action="cancel"]').count(),0);
 const target=legalTargets(model,survey)[0],targetBox=await page.locator(`[data-cell="${target}"]`).boundingBox();
 await drag(survey,targetBox.x+targetBox.width/2,targetBox.y+targetBox.height/2);
 assert.ok(await page.locator('.drag-legal').count(),await page.locator('body').innerText());assert.ok(await page.locator('.drag-illegal').count());assert.ok(await page.locator('.drag-hover').count());assert.ok(await page.locator('.range-preview').count());
 await page.mouse.up();reduce({type:'play',cardId:survey});reduce({type:'target',targetId:target});await pending();assert.equal(await page.locator(`[data-context="hand"][data-card="${survey}"]`).count(),0);
 const draw=model.hand.find(id=>model.cards[id].definitionId==='logistics');assert.ok(draw);
 await drag(draw,15,80);await page.mouse.up();assert.ok(await page.locator(`[data-context="hand"][data-card="${draw}"]`).count(),'invalid drag of AUTO card must not consume');
 const board=await page.locator('.board-viewport').boundingBox();await drag(draw,board.x+board.width/2,board.y+30);await page.mouse.up();reduce({type:'play',cardId:draw});await pending();
 const inspect=model.hand.find(id=>model.cards[id].definitionId==='detective');assert.ok(inspect);await command({type:'play',cardId:inspect});await command({type:'target',targetId:legalTargets(model,inspect)[0]});await pending();
 const fieldPerson=model.board.find(c=>c.present&&c.known==='safe'&&cardDefinitions[personById[c.personId].cardId].timing==='field');assert.ok(fieldPerson);
 const recruiter=model.hand.find(id=>model.cards[id].definitionId==='recruitment');await command({type:'play',cardId:recruiter});await command({type:'target',targetId:fieldPerson.id});await pending();
 const fieldCard=Object.values(model.cards).find(c=>c.personId===fieldPerson.personId).id;
 for(let i=0;i<4&&!model.hand.includes(fieldCard);i++){await command({type:'endRound'});await pending();}
 assert.ok(model.hand.includes(fieldCard));await command({type:'play',cardId:fieldCard});
 const fieldBoard=await page.locator('.board-grid').boundingBox(),fieldViewport=await page.locator('.board-viewport').boundingBox();assert.ok(fieldBoard.height<=fieldViewport.height+2,'Field deployment must automatically refit the board');
 assert.ok(await page.locator('.field-avatar').count());assert.equal(await page.locator('.table-field .mini-desc').count(),0);
 await page.locator('.field-avatar').first().click();assert.ok(await page.locator('.detail-modal').count());await page.keyboard.press('Escape');
 await page.locator('[data-action="expand-hand"]').click();assert.equal(await page.locator('.expanded-hand').count(),0);
 await page.locator('[data-action="zoom-in"]').click();const style=await page.locator('.board-grid').getAttribute('style');
 await page.mouse.move(board.x+board.width/2,board.y+10);await page.mouse.down();await page.mouse.move(board.x+board.width/2+90,board.y+40,{steps:5});await page.mouse.up();assert.notEqual(await page.locator('.board-grid').getAttribute('style'),style);await page.locator('[data-action="zoom-fit"]').click();
 await page.locator('.prototype-fx').last().waitFor({state:'detached'});await page.waitForFunction(()=>getComputedStyle(document.querySelector('#toast')).opacity==='0');await page.screenshot({path:'artifacts/ux-playable-1600.png',fullPage:true});
 // Normal UI five-night path. End each night after all six periods, with no injected state.
 await start(1);
 for(let night=0;night<5;night++){
  assert.equal(model.night,night);assert.equal(model.maxRounds,6);assert.equal(await page.locator('.board-cell').count(),[16,20,25,30,36][night]);
  const b=await page.locator('.board-grid').boundingBox(),v=await page.locator('.board-viewport').boundingBox();assert.ok(b.y>=v.y-2&&b.y+b.height<=v.y+v.height+2);
  if(night===4)await page.locator('.prototype-fx').last().waitFor({state:'detached'});
  if(night===4)await page.screenshot({path:'artifacts/ux-fifth-night-1600.png',fullPage:true});
  for(let round=1;round<=6;round++){assert.equal(model.round,round);await command({type:'endRound'});await pending();}
  assert.equal(model.phase.kind,'result');await page.keyboard.press('Escape');assert.equal(await page.locator('.result-modal').count(),0);await page.locator('[data-action="resume-panel"]').click();await command({type:'continue'});await pending();
 }
 assert.equal(model.phase.kind,'complete');await page.locator('.result-modal .close').click();assert.equal(await page.locator('.result-modal').count(),0);await page.locator('[data-action="resume-panel"]').click();
 await page.screenshot({path:'artifacts/ux-complete.png',fullPage:true});assert.deepEqual(errors,[]);
 // Component fixtures verify actual Return1/Return2 default stacking without modifying a live run.
 const fixture=await browser.newPage({viewport:{width:1600,height:900}});await fixture.goto('http://127.0.0.1:4173');
 for(const actual of [2,3]){
  await fixture.evaluate(async actual=>{const {detailPanel}=await import('/src/ui/details.js');document.querySelector('#app').innerHTML=detailPanel({baseId:'hunter',actual,viewed:actual,name:'猎人',context:'测试夹具'});},actual);
  assert.equal(await fixture.locator('.stage-card.viewing').getAttribute('data-stage'),String(actual));assert.equal(await fixture.locator('.stage-card.actual').getAttribute('data-stage'),String(actual));
 }
 // FX component contract: eight separate motion semantics and no input interception.
 await fixture.evaluate(async()=>{
  const {playFeedback}=await import('/src/ui/feedback.js');
  const kinds=['kill','recruit','banish','protect','inspect','mark','arrival','retire'];
  const rects=new Map(kinds.map((k,i)=>[k,new DOMRect(100+i*170,350,80,80)]));
  playFeedback(kinds.map(kind=>({kind,target:kind,name:'测试角色',source:'测试来源'})),rects,true);
 });
 const effects=await fixture.locator('.prototype-fx').evaluateAll(els=>els.map(e=>({animation:getComputedStyle(e).animationName,pointer:getComputedStyle(e).pointerEvents})));
 assert.equal(effects.length,8);assert.equal(new Set(effects.map(e=>e.animation)).size,8);assert.ok(effects.every(e=>e.pointer==='none'));
 // Framework supplies navigation, operation lock, waiting and skip without final tutorial prose.
 await fixture.evaluate(async()=>{
  const {TutorialController}=await import('/src/ui/tutorial.js');document.querySelector('#app').innerHTML='<button id="allowed">测试目标</button><button id="blocked">无关操作</button>';
  window.tutorialTest=new TutorialController();window.blockedClicks=0;document.querySelector('#blocked').onclick=()=>window.blockedClicks++;
  window.tutorialTest.start([{id:'a',selector:'#allowed',text:'测试步骤',lockOthers:true,waitForAction:'inspect'},{id:'b',selector:'#blocked',text:'第二步'}]);
 });
 assert.ok(await fixture.getByRole('button',{name:'Next',exact:true}).isDisabled());await fixture.evaluate(()=>document.querySelector('#blocked').click());assert.equal(await fixture.evaluate(()=>window.blockedClicks),0);
 await fixture.evaluate(()=>window.tutorialTest.notify('inspect'));assert.equal(await fixture.locator('.tutorial-panel p').innerText(),'第二步');await fixture.getByRole('button',{name:'Back',exact:true}).click();assert.equal(await fixture.locator('.tutorial-panel p').innerText(),'测试步骤');await fixture.getByRole('button',{name:'Skip / ×',exact:true}).click();assert.equal(await fixture.locator('.tutorial-layer').count(),0);
 await fixture.close();console.log('UX验收通过：1600×900、阶段扇面、关键词逐层关闭、全部浏览面板关闭、点击/拖动施法、无效AUTO回弹、两种手牌、范围预览、笔记、平移缩放、实际30时段五夜流程；无页面异常。');
}catch(error){await page.screenshot({path:'artifacts/ux-test-failure.png',fullPage:true});throw error;}finally{await browser.close();}
