import {makeRuntime} from '../balance/runtime.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

// Mutate exported configuration objects in the disposable runtime only.
export async function coreRuntime(directory, variant='baseline') {
 if(!['baseline','capacity','penalty'].includes(variant)) throw Error('Unknown experiment');
 const runtime=await makeRuntime(directory,{variant:'A1'});
 const load=p=>import(pathToFileURL(resolve(runtime.root,p)).href);
 const {rules}=await load('config/rules.js');
 const {cardDefinitions}=await load('content/cards.js');
 const {stageDefinitions}=await load('content/abilities.js');
 if(variant==='penalty')rules.score.survivingThreat=-10;
 if(variant==='capacity'){
  // Single parameter: direct kill target-count multiplier. No extra card or draw.
  for(const d of [...Object.values(cardDefinitions),...Object.values(stageDefinitions).flatMap(Object.values)])
   if(d.effect==='kill') {d.count=(d.count??1)*2;d.upto=true;}
 }
 return {...runtime,variant,queries:await load('core/queries.js'),rules};
}
