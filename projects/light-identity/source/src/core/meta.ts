// 局外成长（meta）存储抽象：浏览器用 localStorage，Node（测试/bot）用内存桩。
// 依据《项目同步/建模/局外成长_设计_v1.md》（Proposed）。

export interface MetaState {
  version: 1;
  stars: number;
  bestRating: string | null;
  bestScore: number;
  unlockedTalents: string[];
  unlockedDifficulties: string[];
  codex: { roles: string[]; endings: string[]; relics: string[] };
  runs: number;
  wins: number;
}

export function emptyMeta(): MetaState {
  return {
    version: 1, stars: 0, bestRating: null, bestScore: 0,
    // n0 新手礼包：白送 2 个天赋位（实测 4% → 38% 的天赋曲线过于陡峭，见 §14.4）
    unlockedTalents: ['eye', 'veteran'], unlockedDifficulties: ['n0'],
    codex: { roles: [], endings: [], relics: [] },
    runs: 0, wins: 0,
  };
}

const memory = new Map<string, MetaState>();
const KEY = 'light-identity-meta';

export function loadMeta(forceMemory = false): MetaState {
  if (forceMemory || typeof localStorage === 'undefined') {
    return memory.get(KEY) ?? emptyMeta();
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<MetaState>;
    return { ...emptyMeta(), ...parsed, codex: { ...emptyMeta().codex, ...(parsed.codex ?? {}) } };
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(meta: MetaState, forceMemory = false): void {
  if (forceMemory || typeof localStorage === 'undefined') {
    memory.set(KEY, meta);
    return;
  }
  try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* 忽略配额错误 */ }
}

/** 评级：按活到第几夜 + 是否五夜全清；prestige 天赋给评级加成（A/S 更容易）。 */
export function ratingFor(completedNight: number, allClear: boolean, ratingBoost = 0): string | null {
  const base = completedNight >= 5 ? (allClear ? 'S' : 'A')
    : completedNight >= 4 ? 'B'
    : completedNight >= 3 ? 'C'
    : null;
  if (base && ratingBoost > 0 && (base === 'B' || base === 'C')) {
    return ratingBoost >= 0.1 ? (base === 'B' ? 'A' : 'B') : base;
  }
  return base;
}

/** 难度解锁校验。 */
export function isDifficultyUnlocked(meta: MetaState, diff: string): boolean {
  const need = (diff === 'n1' ? 8 : diff === 'n2' ? 15 : 0);
  return meta.stars >= need && (meta.unlockedDifficulties.includes(diff) || need === 0);
}

/** 结算后把本局结果并入 meta：星/图鉴/结局/胜场。失败局不计评级与星。 */
export function applyRunResult(meta: MetaState, r: {
  completedNight: number; allClear: boolean; score: number; won: boolean;
  roles: string[]; relics: string[]; endings: string[]; talentIds: string[];
}): MetaState {
  const rating = r.won ? ratingFor(r.completedNight, r.allClear) : null;
  const stars = rating ? (({ C: 1, B: 2, A: 3, S: 5 } as Record<string, number>)[rating] ?? 0) : 0;
  const next: MetaState = {
    ...meta,
    stars: meta.stars + stars,
    bestScore: Math.max(meta.bestScore, r.score),
    bestRating: rating && (!meta.bestRating || ['C','B','A','S'].indexOf(rating) > ['C','B','A','S'].indexOf(meta.bestRating)) ? rating : meta.bestRating,
    codex: {
      roles: [...new Set([...meta.codex.roles, ...r.roles])],
      relics: [...new Set([...meta.codex.relics, ...r.relics])],
      endings: [...new Set([...meta.codex.endings, ...r.endings])],
    },
    runs: meta.runs + 1,
    wins: meta.wins + (r.won ? 1 : 0),
  };
  // 解锁：n1（8 星）/ n2（15 星）
  if (next.stars >= 8 && !next.unlockedDifficulties.includes('n1')) next.unlockedDifficulties.push('n1');
  if (next.stars >= 15 && !next.unlockedDifficulties.includes('n2')) next.unlockedDifficulties.push('n2');
  return next;
}

