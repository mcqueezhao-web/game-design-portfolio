import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {newRun,dispatch} from '../dist/src/core/engine.js';
import {definition,legalTargets} from '../dist/src/core/queries.js';
import {cardDefinitions,personById} from '../dist/src/content/cards.js';
const require=createRequire(import.meta.url);
const {chromium}=require(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await mkdir('artifacts',{recursive:true});
let model;
async function command(c){
 const result=dispatch(model,c);assert.equal(result.error,undefined,JSON.stringify(c));
 if(c.type==='play')await page.locator(`.hand-cards [data-card="${c.cardId}"]`).click();
 else if(c.type==='activate')await page.locator(`.field-cards [data-card="${c.cardId}"]`).click();
 else if(c.type==='target'){
  if(c.targetId.startsWith('action:'))await page.locator(`[data-choice="${c.targetId}"]`).click();
  else if(c.targetId.startsWith('cell-'))await page.locator(`[data-cell="${c.targetId}"]`).click();
  else {
   const modal=page.locator(`.queue-modal [data-card="${c.targetId}"]`);
   await (await modal.count()?modal:page.locator(`[data-card="${c.targetId}"]`).first()).click();
  }
 }else if(c.type==='confirmChoice')await page.locator('[data-action="confirm-choice"]').last().click();
 else if(c.type==='discard')await page.locator(`[data-card="${c.cardId}"]`).first().click();
 else if(c.type==='endNight'){page.once('dialog',d=>d.accept());await page.locator('[data-action="night"]').click();}
 else await page.locator(`[data-action="${{endRound:'round',continue:'continue',cancel:'cancel'}[c.type]}"]`).click();
 model=result.state;
 await page.locator('.resolution').waitFor({state:'detached'});
 assert.deepEqual(errors,[]);
}
async function pending(){
 for(let i=0;i<500;i++){
  const p=model.phase;
  if(p.kind==='choice'){
   if(p.options.includes('action:no'))await command({type:'target',targetId:'action:no'});
   else if(p.min===0)await command({type:'confirmChoice'});
   else await command({type:'target',targetId:p.options.find(id=>!p.selected.includes(id))});
  }else if(p.kind==='discard')await command({type:'discard',cardId:model.hand[0]??model.field[0]});
  else return;
 }
 throw Error('Pending choices did not terminate');
}
async function start(seed){
 await page.goto('http://127.0.0.1:4173');
 await page.locator('[data-action="settings"]').click();
 assert.equal(await page.locator('.settings-modal input[type="range"]:disabled').count(),3);
 await page.locator('[data-preference="animations"]').uncheck();
 await page.locator('.settings-modal [data-action="close"]').last().click();
 await page.locator('#seed-input').fill(String(seed));await page.locator('[data-action="start"]').click();
 model=newRun(seed);
 await page.getByRole('button',{name:'明白了',exact:true}).click();await pending();
}
try{
 await start(42);
 assert.equal(await page.locator('.board-cell').count(),16);
 assert.ok(await page.locator('.empty-cell').count());
 assert.ok((await page.locator('.status-panel').innerText()).includes('3–5'));
 const first=page.locator('.board-cell.occupied').first();
 await page.locator('[data-pen="safe"]').click();await first.click();assert.ok((await page.locator('.guess-note').innerText()).includes('疑好'));
 await page.locator('[data-pen="threat"]').click();await first.click();assert.ok((await page.locator('.guess-note').innerText()).includes('疑坏'));
 await page.locator('[data-pen="clear"]').click();await first.click();assert.equal(await page.locator('.guess-note').count(),0);await page.locator('[data-pen="off"]').click();
 await first.click({button:'right'});assert.equal(await page.locator('.stage-comparison section').count(),3);assert.ok(!(await page.locator('.stage-comparison').innerText()).includes('待定'));await page.keyboard.press('Escape');
 const survey=model.hand.find(id=>model.cards[id].definitionId==='survey');
 await page.locator(`[data-card="${survey}"]`).hover();assert.equal(await page.locator('.hover-detail').count(),0);
 await page.locator(`[data-card="${survey}"]`).click({button:'right'});await page.locator('.hover-detail [data-keyword="标记"]').click();assert.ok((await page.locator('.keyword-explanation').innerText()).includes('实时'));await page.keyboard.press('Escape');
 await page.locator('[data-action="zoom-in"]').click();const before=await page.locator('.board-grid').getAttribute('style');
 const viewport=await page.locator('.board-viewport').boundingBox();await page.mouse.move(viewport.x+15,viewport.y+viewport.height-15);await page.mouse.down();await page.mouse.move(viewport.x+100,viewport.y+viewport.height-40,{steps:5});await page.mouse.up();assert.notEqual(await page.locator('.board-grid').getAttribute('style'),before);await page.locator('[data-action="zoom-fit"]').click();
 await command({type:'play',cardId:survey});await command({type:'target',targetId:legalTargets(model,survey)[0]});await pending();assert.equal(await page.locator('.field-cards [data-card]').count(),0);
 const logistics=model.hand.find(id=>model.cards[id].definitionId==='logistics');await command({type:'play',cardId:logistics});await pending();
 const desired=model.board.find(c=>c.present&&c.identity==='safe'&&!c.protected&&cardDefinitions[personById[c.personId].cardId].timing==='field');
 assert.ok(desired,'Seed must offer a safe field character for UI coverage');
 if(!desired.known){const inspector=model.hand.find(id=>model.cards[id].definitionId==='detective');await command({type:'play',cardId:inspector});await command({type:'target',targetId:desired.id});await pending();}
 const recruiter=model.hand.find(id=>model.cards[id].definitionId==='recruitment');await command({type:'play',cardId:recruiter});await command({type:'target',targetId:desired.id});await pending();
 const recruited=Object.values(model.cards).find(c=>c.personId===desired.personId).id;
 for(let i=0;i<3&&!model.hand.includes(recruited);i++){await command({type:'endRound'});await pending();}
 assert.ok(model.hand.includes(recruited));await command({type:'play',cardId:recruited});assert.equal(await page.locator('.field-cards [data-card]').count(),1);
 await page.locator('.field-cards [data-card]').click({button:'right'});assert.equal(await page.locator('.stage-comparison section').count(),3);await page.keyboard.press('Escape');
 await page.screenshot({path:'artifacts/v2-battle.png',fullPage:true});
 // Acquire a real protector through normal play, then verify optional trigger buttons.
 let protectorSeed;
 for(let seed=1;seed<=1000&&!protectorSeed;seed++){
  let candidate=newRun(seed);
  for(let n=0;n<100&&candidate.phase.kind==='choice';n++){
   const p=candidate.phase,c=p.min===0?{type:'confirmChoice'}:{type:'target',targetId:p.options.includes('action:no')?'action:no':p.options.find(id=>!p.selected.includes(id))};
   candidate=dispatch(candidate,c).state;
  }
  if(candidate.phase.kind==='playing'&&!candidate.board.some(c=>c.present&&personById[c.personId].cardId==='old-patrol')&&candidate.board.some(c=>c.present&&c.identity==='safe'&&personById[c.personId].cardId==='protector'))protectorSeed=seed;
 }
 assert.ok(protectorSeed);await start(protectorSeed);
 const protector=model.board.find(c=>c.present&&personById[c.personId].cardId==='protector');
 async function obtainHand(defId){
  for(let n=0;n<6;n++){
   const id=model.hand.find(id=>model.cards[id].definitionId===defId);if(id)return id;
   const draw=model.hand.find(id=>model.cards[id].definitionId==='logistics');
   if(draw)await command({type:'play',cardId:draw});else await command({type:'endRound'});
   await pending();assert.equal(model.phase.kind,'playing');
  }
  throw Error('Could not draw '+defId);
 }
 if(!protector.known){const id=await obtainHand('detective');await command({type:'play',cardId:id});await command({type:'target',targetId:protector.id});await pending();}
 const recruitment=await obtainHand('recruitment');await command({type:'play',cardId:recruitment});await command({type:'target',targetId:protector.id});await pending();
 const protectorCard=await obtainHand('protector');await command({type:'play',cardId:protectorCard});
 const investigation=await obtainHand('detective');const safeTarget=model.board.find(c=>c.present&&!c.known&&c.identity==='safe');assert.ok(safeTarget);
 await command({type:'play',cardId:investigation});await command({type:'target',targetId:safeTarget.id});
 assert.ok(await page.locator('[data-choice="action:yes"]').count());await command({type:'target',targetId:'action:yes'});await pending();
 assert.equal(model.board.filter(c=>c.protected).length,1);
 await page.screenshot({path:'artifacts/v2-trigger.png',fullPage:true});
 // Independent deterministic five-night regression from the real UI, without injected game state.
 await start(1);
 for(let night=0;night<5;night++){
  assert.equal(await page.locator('.board-cell').count(),[16,20,25,30,36][night]);
  assert.equal(model.night,night);assert.equal(model.phase.kind,'playing');
  const boxes=await page.locator('.board-grid').boundingBox(),vp=await page.locator('.board-viewport').boundingBox();
  assert.ok(boxes.x>=vp.x-2&&boxes.y>=vp.y-2&&boxes.x+boxes.width<=vp.x+vp.width+2&&boxes.y+boxes.height<=vp.y+vp.height+2,'Board must fit viewport');
  if(night===4)await page.screenshot({path:'artifacts/v2-fifth-night.png',fullPage:true});
  await command({type:'endNight'});await pending();assert.equal(model.phase.kind,'result');await command({type:'continue'});await pending();
 }
 assert.equal(model.phase.kind,'complete');assert.ok((await page.locator('.result-modal').innerText()).includes('五夜完成'));
 await page.screenshot({path:'artifacts/v2-complete.png',fullPage:true});assert.deepEqual(errors,[]);
 console.log('V2浏览器验收通过：设置、笔记、空格、右键三阶段详情、关键词、扇形手牌、缩放拖动、标记、招募、站场部署、五夜UI流程；无页面异常。');
}finally{await browser.close();}
