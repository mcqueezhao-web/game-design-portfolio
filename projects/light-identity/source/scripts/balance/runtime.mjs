// Instrument a disposable copy only. No production source/configuration is edited.
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
export async function makeRuntime(directory,{variant='A1'}={}){
 if(!['A0','A1','A2'].includes(variant))throw Error('Unknown diagnostic variant');
 const root=resolve(directory);await mkdir(root,{recursive:true});
 await cp(new URL('../../dist/src/',import.meta.url),root,{recursive:true});
 await writeFile(resolve(root,'package.json'),'{"type":"module"}');
 const path=resolve(root,'core/engine.js');let code=await readFile(path,'utf8');
 const hash=createHash('sha256').update(code).digest('hex');
 function patch(from,to){if(code.split(from).length!==2)throw Error('Instrumentation anchor changed: '+from);code=code.replace(from,to);}
 // Normalize the current formal A1 only inside the disposable test copy.
 patch('s).filter(c => c.id !== t.target).slice(0, count)', 's).slice(0, count)');
 code='let observer=null,disabled=false;\nexport function configure(fn,off=false){observer=fn;disabled=off;}\nfunction trace(s,type,data={}){observer?.(s,type,data);}\n'+code;
 patch('function emit(s, e) {','function emit(s, e) { trace(s,"event",e);');
 patch('function feedback(s, kind, target) {','function feedback(s, kind, target) { trace(s,"feedback",{kind,target});');
 patch('function award(s, amount, label) {','function award(s, amount, label) { trace(s,"award",{amount,label});');
 patch('s.draw.push(...s.discard);','trace(s,"refill",{ids:[...s.discard]}); s.draw.push(...s.discard);');
 patch('        drawn++;','        trace(s,"draw",{id}); drawn++;');
 patch('function leave(s, c, reason) {','function leave(s, c, reason) { trace(s,"leave",{cell:{...c},reason});');
 patch('    c.known = c.identity;\n    if (c.identity === \'threat\')', '    trace(s,"attempt",{target,known:c.known,success:c.identity===\'safe\'});\n    c.known = c.identity;\n    if (c.identity === \'threat\')');
 patch('    s.discard.push(newId);','    s.discard.push(newId); trace(s,"recruited",{id:newId,target,position:s.discard.length});');
 patch('function consume(s, id, d) {','function consume(s, id, d) { trace(s,"use",{id});');
 patch('function beginAbility(s, id, d) {','function beginAbility(s, id, d) { trace(s,"source",{id});');
 patch('s.pendingDrawBonus = (s.pendingDrawBonus ?? 0) + (d.drawCount ?? 0);','s.pendingDrawBonus = (s.pendingDrawBonus ?? 0) + (d.drawCount ?? 0); trace(s,"bonusScheduled",{id,count:d.drawCount??0});');
 patch('remove(s.discard, target);\n                s.hand.push(target);','remove(s.discard, target);\n                s.hand.push(target); trace(s,"transferHand",{id:target});');
 patch('            s.hand.push(card);','            s.hand.push(card); trace(s,"transferHand",{id:card});');
 patch('        const t = s.tasks.shift(), ids = t.ids ?? [], d = t.ability;','        const t = s.tasks.shift(), ids = t.ids ?? [], d = t.ability; trace(s,"task",{task:t});');
 patch('function roundDraw(s) {','function roundDraw(s) { trace(s,"source",{id:null,phase:"natural-draw"});');
 patch('                s.field.push(id);','                s.field.push(id); trace(s,"deploy",{id});');
 patch("case 'old-patrol':\n            for (const c of shuffle(s.board.filter(c => c.present && c.known && !c.protected), s).slice(0, count))\n                banish(s, c.id);\n            break;", "case 'old-patrol': {\n const selected=shuffle(s.board.filter(c=>c.present&&c.known&&!c.protected),s).slice(0,count);\n trace(s,'oldPatrol',{targets:selected.map(c=>c.id),disabled});\n if(!disabled)for(const c of selected)banish(s,c.id);\n break; }");
 // Filter a shared full permutation, rather than reshuffling a shorter eligible list.
 // A0 is byte-for-byte equivalent in state/RNG; later divergent boards can still diverge.
 if(variant!=='A0'){
  patch('const selected=shuffle(s.board.filter(c=>c.present&&c.known&&!c.protected),s).slice(0,count);',
   `const selected=shuffle(s.board.filter(c=>c.present&&c.known&&!c.protected),s).filter(c=>${variant==='A1'?'c.id!==t.target':'(t.diagnosticKnownBefore??[]).includes(c.id)'}).slice(0,count);`);
 }
 if(variant==='A2'){
  patch("    feedback(s, 'inspect', target);", "    const diagnosticKnownBefore=s.board.filter(x=>x.present&&x.known).map(x=>x.id);\n    feedback(s, 'inspect', target);");
  patch("emit(s, { kind: 'inspect', target, identity: c.identity });", "emit(s, { kind: 'inspect', target, identity: c.identity, diagnosticKnownBefore });");
  patch('s.tasks.push(...collectTriggers(s, e));', 's.tasks.push(...collectTriggers(s, e).map(t=>e.kind===\'inspect\'&&t.ability?.id===\'old-patrol\'?{...t,diagnosticKnownBefore:e.diagnosticKnownBefore}:t));');
 }
 await writeFile(path,code);
 return {engine:await import(pathToFileURL(path).href),hash,root};
}
