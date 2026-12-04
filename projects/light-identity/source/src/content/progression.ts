import type { CardDefinition, RunState, Stage } from '../core/types.js';

import { stageDefinitions } from './abilities.js';
import { r6StageDefinitions } from './cards-r6.js';
import { catalogModeNow } from './cards.js';
import { whiteStageDefinitions } from './white-model.js';
export const stageAbilities:Record<string,Partial<Record<2|3,Partial<CardDefinition>>>> = {...stageDefinitions, ...whiteStageDefinitions};
export function personStage(s:RunState,personId?:string):Stage {
  return personId?s.history[personId]?.stage??1:1;
}
export function stageAbility(base:CardDefinition,stage:Stage):CardDefinition {
  if(stage===1)return base;
  const map=catalogModeNow()==='r6'?(r6StageDefinitions[base.id]??stageAbilities[base.id]):stageAbilities[base.id];
  return {...base,...map?.[stage]};
}
