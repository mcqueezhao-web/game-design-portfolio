import type { RunState } from './types.js';
export function random(state: Pick<RunState,'rng'>): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function shuffle<T>(items: T[], state: Pick<RunState,'rng'>): T[] {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j = Math.floor(random(state)*(i+1));
    [result[i],result[j]] = [result[j]!,result[i]!];
  }
  return result;
}
