// v3 棋盘：网格、八邻、数字线索（实时重算，D03）
import { BOARD } from '../../config/v3-params.js';
import { COLORS } from './content.js';
import { randInt, shuffle, type Rng } from './rng.js';
import type { Cell } from './types.js';

export interface BoardLayout {
  cols: number;
  rows: number;
  cells: Cell[];
  threatStart: number;
  population: number;
}

export function neighbors8(idx: number, cols: number, rows: number): number[] {
  const x = idx % cols;
  const y = Math.floor(idx / cols);
  const out: number[] = [idx];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) out.push(ny * cols + nx);
    }
  }
  return out;
}

export function buildBoard(rng: Rng, night: number): BoardLayout {
  const cfg = BOARD[night - 1];
  if (!cfg) throw new Error(`未知夜晚：${night}`);
  const { cols, rows, population, threat } = cfg;
  const total = cols * rows;
  const pop = Math.min(randInt(rng, population[0], population[1]), total);
  const threatCount = Math.min(randInt(rng, threat[0], threat[1]), pop);

  const cells: Cell[] = Array.from({ length: total }, (_, idx) => ({
    idx, state: 'EMPTY' as const, threat: false, color: null, clue: null, revealed: null, marked: false,
  }));

  const order = shuffle(rng, Array.from({ length: total }, (_, i) => i));
  const occupied = order.slice(0, pop);
  const threatSet = new Set(occupied.slice(0, threatCount));

  for (const idx of occupied) {
    const cell = cells[idx] as Cell;
    cell.state = 'OCCUPIED';
    cell.threat = threatSet.has(idx);
    cell.color = COLORS[Math.floor(rng() * COLORS.length)] ?? 'red';
  }
  recomputeClues(cells, cols, rows);
  return { cols, rows, cells, threatStart: threatCount, population: pop };
}

/** 初始线索：随机挑若干相邻的场上实体格标记（= 公开它们的数字）。U09 的"2/4/5/6/7"待定，先按旧版 initialClues=2 */
export function markInitialClues(cells: Cell[], rng: Rng, count: number): number[] {
  const occupied = cells.filter((c) => c.state === 'OCCUPIED').map((c) => c.idx);
  if (occupied.length === 0 || count <= 0) return [];
  const picked = new Set<number>();
  // 先取一对相邻格（旧版行为），不足再随机补
  const cols = Math.max(1, Math.round(Math.sqrt(cells.length)));
  for (const idx of occupied) {
    if (picked.size >= count) break;
    const neigh = neighbors8(idx, cols, Math.round(cells.length / cols)).filter((j) => j !== idx && occupied.includes(j));
    if (neigh.length > 0) {
      picked.add(idx);
      if (picked.size < count) picked.add(neigh[Math.floor(rng() * neigh.length)] as number);
    }
  }
  while (picked.size < count) picked.add(occupied[Math.floor(rng() * occupied.length)] as number);
  for (const idx of picked) {
    const cell = cells[idx];
    if (cell) cell.marked = true;
  }
  return [...picked];
}

/** 重算所有有实体格子的数字线索；返回发生变化的格子 */
export function recomputeClues(cells: Cell[], cols: number, rows: number): Array<{ idx: number; from: number | null; to: number | null }> {
  const changed: Array<{ idx: number; from: number | null; to: number | null }> = [];
  for (const cell of cells) {
    const before = cell.clue;
    if (cell.state !== 'OCCUPIED') {
      cell.clue = null;
    } else {
      let n = 0;
      for (const j of neighbors8(cell.idx, cols, rows)) {
        const other = cells[j];
        if (other && other.state === 'OCCUPIED' && other.threat) n++;
      }
      cell.clue = n;
    }
    if (before !== cell.clue) changed.push({ idx: cell.idx, from: before, to: cell.clue });
  }
  return changed;
}

/** 场上存活实体数 */
export function occupiedCount(cells: Cell[]): number {
  return cells.reduce((n, c) => n + (c.state === 'OCCUPIED' ? 1 : 0), 0);
}

/** 场上存活 Threat 数（引擎内部用，不得暴露给玩家端） */
export function threatCount(cells: Cell[]): number {
  return cells.reduce((n, c) => n + (c.state === 'OCCUPIED' && c.threat ? 1 : 0), 0);
}

/** 移除一个实体并重算线索 */
export function removeEntity(caches: Cell[], cols: number, rows: number, idx: number): Array<{ idx: number; from: number | null; to: number | null }> {
  const cell = caches[idx];
  if (!cell || cell.state !== 'OCCUPIED') return [];
  cell.state = 'CLEARED';
  cell.color = null;
  cell.revealed = null;
  cell.marked = false;
  return recomputeClues(caches, cols, rows);
}
