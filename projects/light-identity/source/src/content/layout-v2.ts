import { layoutTestParameters } from '../config/lifecycle.js';
import { shuffle } from '../core/random.js';
import type { RunState } from '../core/types.js';

export interface LayoutCell { id: string; x: number; y: number; occupied: boolean; }

/** Fixed logical grid. Empty cells remain real cells with stable coordinates. */
export function rectangularLayout(columns: number, rows: number, population: number,
  s: Pick<RunState, 'rng'>): LayoutCell[] {
  if (![columns, rows, population].every(Number.isInteger) || columns < 1 || rows < 1 ||
      population < 0 || population > columns * rows) throw new Error('棋盘尺寸或人数无效。');
  const coordinates = Array.from({ length: columns * rows }, (_, i) => ({
    id: `cell-${i % columns}-${Math.floor(i / columns)}`,
    x: i % columns, y: Math.floor(i / columns), occupied: true,
  }));
  const emptyCount = coordinates.length - population;
  if (!emptyCount) return coordinates;
  if (!population) return coordinates.map(c => ({ ...c, occupied: false }));
  let best = new Set<number>(), bestScore = Infinity;
  // Minimise adjacent empty pairs among a finite number of random candidates.
  // This is deliberately a tunable prototype heuristic, not a forced layout.
  for (let attempt = 0; attempt < layoutTestParameters.attempts; attempt++) {
    const empty = new Set(shuffle(coordinates.map((_, i) => i), s).slice(0, emptyCount));
    let score = 0;
    for (const i of empty) {
      const c = coordinates[i]!;
      if (c.x + 1 < columns && empty.has(i + 1)) score++;
      if (c.y + 1 < rows && empty.has(i + columns)) score++;
    }
    if (score < bestScore) { best = empty; bestScore = score; }
    if (score === 0) break;
  }
  return coordinates.map((c, i) => ({ ...c, occupied: !best.has(i) }));
}
