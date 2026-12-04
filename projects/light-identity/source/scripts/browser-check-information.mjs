import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fixture,play,act,putField} from '../tests/helpers.mjs';
import {addCard} from '../dist/src/core/engine.js';
import {people} from '../dist/src/content/cards.js';
const require=createRequire(import.meta.url),{chromium}=require(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'}),page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
// Expose an isolated fixture adapter only through the test browser response, never in shipped code.
await page.route('**/src/ui/main.js',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text())+`
window.qa={load(s){state=s;started=true;queue=null;detail=null;help=false;settings=false;logs=false;modalDismissed=false;fittedNight=-1;document.querySelector("#toast").classList.remove("show");render();},snapshot(){return JSON.stringify(state);}};`});});
await page.goto('http://127.0.0.1:4173/');await page.waitForFunction(()=>window.qa);
const load=s=>page.evaluate(s=>window.qa.load(s),s),snapshot=()=>page.evaluate(()=>window.qa.snapshot());
await mkdir('artifacts',{recursive:true});
try{
 let s=fixture(['detective','logistics']);const p=people.find(p=>p.cardId==='hunter');s.hand.push(addCard(s,p.cardId,p.id,2));s.draw.push(addCard(s,p.cardId,p.id,3));s.discard.push(addCard(s,'logistics'));
 s.phase={kind:'discard',intent:'night',chosen:[]};await load(s);const before=await snapshot();
 for(const action of ['draw-queue','discard-queue']){
  await page.locator(`[data-action="${action}"]`).click();assert.ok(await page.locator('.queue-modal').count());
  await page.locator('.queue-modal [data-card]').first().click();assert.equal(await page.locator('.detail-modal').count(),1);await page.keyboard.press('Escape');
  assert.equal(await snapshot(),before);await page.keyboard.press('Escape');assert.equal(await snapshot(),before);assert.equal(await page.locator('.queue-modal').count(),0);
  await page.locator(`[data-action="${action}"]`).click();await page.locator('.queue-modal .close').click();assert.equal(await snapshot(),before);
 }
 assert.equal(await page.locator('.hand-cards .return-badge').textContent(),'R1');
 await page.locator('.compact-detail').last().click();assert.equal(await page.locator('.stage-card.actual').getAttribute('data-stage'),'2');
 const shape=await page.locator('.stage-card').evaluateAll(els=>els.map(e=>{const b=e.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(e).transform);return {x:b.x,w:b.width,b:m.b,z:Number(getComputedStyle(e).zIndex)};}));
 assert.ok(shape[0].x<shape[1].x&&shape[1].x<shape[2].x);assert.ok(shape[0].b<0&&shape[2].b>0);assert.ok(shape[1].z>shape[0].z);assert.ok(shape[0].x+shape[0].w>shape[1].x);
 for(const n of [1,3,2]){await page.locator(`[data-view-stage="${n}"]`).click();assert.equal(await page.locator('.stage-card.viewing').getAttribute('data-stage'),String(n));assert.equal(await page.locator('.stage-card.actual').getAttribute('data-stage'),'2');assert.equal(await snapshot(),before);}
 await page.locator('[data-view-stage="2"]').click();await page.screenshot({path:'artifacts/information-detail.png'});await page.keyboard.press('Escape');
 await page.locator('[data-action="expand-hand"]').click();assert.ok(await page.locator('.expanded-hand').count());await page.locator('[data-action="expand-hand"]').click();
 const bad=await page.locator('.hand-cards .mini-desc').evaluateAll(els=>els.filter(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2).length);assert.equal(bad,0);
 // Archived public identity and marker are readable, but not a live target.
 s=fixture(['hunter','assistant']);s.board[0].identity='threat';s.board[0].marked=true;s=play(s,'hunter',s.board[0].id);await load(s);
 assert.match(await page.locator('[data-cell="cell-0-0"]').textContent(),/威胁/);assert.match(await page.locator('[data-cell="cell-0-0"]').textContent(),/击杀/);assert.equal(await page.locator('[data-cell="cell-0-0"] .clue').textContent(),'0');
 await page.locator('.hand-cards [data-card]').click();await page.locator('[data-cell="cell-0-0"]').click();assert.match(await page.locator('#toast').textContent(),/不合法/);
 await page.keyboard.press('Escape');
 // Actual nomad task transitions, with both region labels and unchanged source.
 s=fixture(['detective','logistics']);s.draw.push(addCard(s,'patrol'));s.phase={kind:'choice',prompt:'exchange',options:[...s.hand],selected:[],min:1,max:1,task:{kind:'exchangeDrawPrompt',sourceName:'游牧人登场',count:1}};
 await load(s);assert.match(await page.locator('.queue-modal h2').textContent(),/Step 1\/2/);assert.match(await page.locator('.selection-zone h3').textContent(),/HAND/);
 await page.locator('.queue-modal [data-card]').first().click();assert.match(await page.locator('.queue-modal h2').textContent(),/Step 2\/2/);assert.match(await page.locator('.selection-zone h3').textContent(),/DRAW PILE/);
 await page.screenshot({path:'artifacts/information-exchange.png'});await page.locator('.queue-modal [data-card]').click();
 // Risk glyphs appear only on actual risk characters; HUD score changes visibly.
 s=fixture(['hunter']);s.board[0].identity='threat';s.board[10].personId=people.find(p=>p.cardId==='speaker').id;s.board[11].personId=people.find(p=>p.cardId==='old-patrol').id;
 await load(s);assert.equal(await page.locator('.risk-marker').count(),2);assert.equal(await page.locator('.risk-marker').first().textContent(),'');
 await page.locator('.hand-cards [data-card]').click();await page.locator('[data-cell="cell-0-0"]').click();assert.match(await page.locator('[data-stat="score"]').getAttribute('class'),/value-changed/);
 assert.equal(await page.locator('[data-stat="score"] .value-delta').textContent(),'+15');
 const hud=await page.locator('[data-stat="threatRange"]').evaluate(e=>parseFloat(getComputedStyle(e).fontSize));assert.ok(hud>=24);
 await page.waitForTimeout(1300);await page.screenshot({path:'artifacts/information-board-1600.png'});
 const overflow=await page.evaluate(()=>({page:document.documentElement.scrollWidth>innerWidth,main:document.querySelector('main').getBoundingClientRect().bottom>innerHeight+1}));assert.deepEqual(overflow,{page:false,main:false});
 assert.deepEqual(errors,[]);console.log('Information browser QA passed: archive/unknown protection, viewers read-only, X/Esc, R1/R2, outward fan and unchanged state, compact hand, cross-zone steps, risk timing, HUD feedback, 1600x900.');
}finally{await browser.close();}
