import type { CardZone, RunState } from './types.js';

export function zoneOf(s:RunState,id:string):CardZone|null {
  if(s.board.some(c=>c.id===id&&c.present))return 'board';
  for(const zone of ['field','hand','draw','discard'] as const)if(s[zone].includes(id))return zone;
  return null;
}
export function zoneTargets(s:RunState,zones:CardZone[]):string[] {
  return zones.flatMap(zone=>zone==='board'?s.board.filter(c=>c.present).map(c=>c.id):s[zone]);
}
