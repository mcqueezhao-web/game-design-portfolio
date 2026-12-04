// 扫雷式推理引擎（LightIdentity 版）。
//
// 与"人手推"（scripts/global/solver.mjs）的区别：这里用真正的扫雷求解器结构——
//   1) 平凡规则：数字 0 → 邻域全安全；数字 = 邻域未知数 → 全威胁；
//   2) 子集规则：A 的约束 ⊆ B 的约束 → B\A 的雷数 = B.n − A.n（1-2-1 就是它的特例）；
//   3) 前沿分解：把未知格按"同一条约束相连"拆成连通块；
//   4) 枚举：对每个连通块穷举所有与约束一致的布雷方案（带节点上限），
//      得到每格"是威胁"的精确概率；概率 0 / 1 就是确定结论；
//   5) 猜测：没有确定结论时，按概率选风险最低的格子（扫雷高手的做法）。
//
// 只吃公开信息：marked 格的数字 + 已公开身份。绝不读 identity。

const NODE_CAP = 200000;

function nearOf(a, b, mode) {
  if (mode === 'neighbors8') return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1;
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1;
}

/** 从公开棋盘（publicBoard 的输出）构造知识状态。 */
export function buildKnowledge(board, mode = 'neighbors8') {
  const live = board.filter((c) => c.present);
  const known = new Map(live.filter((c) => c.known).map((c) => [c.id, c.known]));
  const unknown = new Set(live.filter((c) => !c.known).map((c) => c.id));
  let contradiction = false;

  // 原始约束（先把已知身份代入）
  const constraints = [];
  for (const cell of live) {
    if (!cell.marked || !Number.isInteger(cell.number)) continue;
    const reach = live.filter((o) => nearOf(cell, o, mode));
    const ids = new Set(reach.filter((o) => !known.has(o.id)).map((o) => o.id));
    const n = cell.number - reach.filter((o) => known.get(o.id) === 'threat').length;
    if (n < 0 || n > ids.size) { contradiction = true; continue; }
    if (ids.size === 0) continue;
    constraints.push({ ids, n });
  }

  // ---- 1) + 2) 平凡规则与子集规则：迭代到不动点，得到"确定结论"
  const certainSafe = new Set();
  const certainThreat = new Set();
  // 引擎已公开的身份就是确定结论（查验/公开过的人）
  for (const [id, identity] of known) { if (identity === 'safe') certainSafe.add(id); else if (identity === 'threat') certainThreat.add(id); }
  let changed = true;
  let passes = 0;
  while (changed && passes++ < 50) {
    changed = false;
    const liveConstraints = [];
    for (const raw of constraints) {
      const ids = new Set([...raw.ids].filter((id) => !known.has(id) && !certainSafe.has(id) && !certainThreat.has(id)));
      const n = raw.n - [...raw.ids].filter((id) => certainThreat.has(id)).length;
      if (ids.size === 0) { if (n !== 0) contradiction = true; continue; }
      if (n < 0 || n > ids.size) { contradiction = true; continue; }
      liveConstraints.push({ ids, n });
    }
    // 平凡：n=0 全安全；n=|ids| 全威胁
    for (const c of liveConstraints) {
      if (c.n === 0) for (const id of c.ids) { if (!certainSafe.has(id)) { certainSafe.add(id); changed = true; } }
      if (c.n === c.ids.size) for (const id of c.ids) { if (!certainThreat.has(id)) { certainThreat.add(id); changed = true; } }
    }
    // 子集：A ⊆ B
    for (const a of liveConstraints) {
      for (const b of liveConstraints) {
        if (a === b || a.ids.size >= b.ids.size) continue;
        let subset = true;
        for (const id of a.ids) if (!b.ids.has(id)) { subset = false; break; }
        if (!subset) continue;
        const rest = new Set([...b.ids].filter((id) => !a.ids.has(id)));
        const restN = b.n - a.n;
        if (restN < 0 || restN > rest.size) { contradiction = true; continue; }
        if (restN === 0) for (const id of rest) { if (!certainSafe.has(id)) { certainSafe.add(id); changed = true; } }
        if (restN === rest.size) for (const id of rest) { if (!certainThreat.has(id)) { certainThreat.add(id); changed = true; } }
      }
    }
  }

  // ---- 3) 前沿分解 + 4) 枚举：算每格的威胁概率
  const residual = [];
  for (const raw of constraints) {
    const ids = new Set([...raw.ids].filter((id) => !certainSafe.has(id) && !certainThreat.has(id) && !known.has(id)));
    const n = raw.n - [...raw.ids].filter((id) => certainThreat.has(id)).length;
    if (ids.size) residual.push({ ids, n });
  }
  // 用并查集把未知格按共享约束连起来
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const add = (id) => { if (!parent.has(id)) parent.set(id, id); };
  for (const c of residual) for (const id of c.ids) add(id);
  for (const c of residual) {
    const list = [...c.ids];
    for (let i = 1; i < list.length; i++) {
      const a = find(list[0]), b = find(list[i]);
      if (a !== b) parent.set(a, b);
    }
  }
  const compOf = new Map();
  for (const id of parent.keys()) {
    const r = find(id);
    if (!compOf.has(r)) compOf.set(r, { cells: new Set(), constraints: [] });
    compOf.get(r).cells.add(id);
  }
  for (const c of residual) {
    const r = find([...c.ids][0]);
    compOf.get(r).constraints.push(c);
  }

  const probability = new Map(); // id → 是威胁的概率
  const components = [];
  for (const [root, comp] of compOf) {
    const ids = [...comp.cells];
    const index = new Map(ids.map((id, i) => [id, i]));
    const local = comp.constraints.map((c) => ({ idx: [...c.ids].map((id) => index.get(id)), n: c.n }));
    const size = ids.length;
    const mineCount = new Int32Array(size);
    let solutions = 0;
    let capped = false;
    if (size > 45) {
      // 大连通块：随机序 DFS 采样（拒绝枚举），保证每格都有有限概率估计
      const K = 4000;
      const order = [...Array(size).keys()].sort(() => Math.random() - 0.5);
      const assign = new Int8Array(size).fill(-1);
      const sums = new Int32Array(local.length);
      const left = new Int32Array(local.length);
      local.forEach((c, i) => { left[i] = c.idx.length; });
      const touches = Array.from({ length: size }, () => []);
      local.forEach((c, ci) => { for (const i of c.idx) touches[i].push(ci); });
      const fits = (i) => touches[i].every((ci) => sums[ci] <= local[ci].n && sums[ci] + left[ci] >= local[ci].n);
      const recS = (p, branch) => {
        if (solutions >= K) return;
        if (p === size) {
          for (let ci = 0; ci < local.length; ci++) if (sums[ci] !== local[ci].n) return;
          solutions++;
          for (let k = 0; k < size; k++) if (assign[k] === 1) mineCount[k]++;
          return;
        }
        const i = order[p];
        const vals = branch === 1 ? [1, 0] : [0, 1];
        for (const v of vals) {
          assign[i] = v;
          for (const ci of touches[i]) { sums[ci] += v; left[ci]--; }
          if (fits(i)) recS(p + 1, Math.random() < 0.5 ? 1 : 0);
          for (const ci of touches[i]) { sums[ci] -= v; left[ci]++; }
        }
        assign[i] = -1;
      };
      recS(0, Math.random() < 0.5 ? 1 : 0);
    } else {
    let nodes = 0;
    const assign = new Int8Array(size).fill(-1);
    const sums = new Int32Array(local.length);
    const left = new Int32Array(local.length);
    local.forEach((c, i) => { left[i] = c.idx.length; });
    const touches = Array.from({ length: size }, () => []);
    local.forEach((c, ci) => { for (const i of c.idx) touches[i].push(ci); });
    const fits = (i) => touches[i].every((ci) => sums[ci] <= local[ci].n && sums[ci] + left[ci] >= local[ci].n);
    const rec = (i) => {
      if (++nodes > NODE_CAP) { capped = true; return; }
      if (i === size) {
        for (let ci = 0; ci < local.length; ci++) if (sums[ci] !== local[ci].n) return;
        solutions++;
        for (let k = 0; k < size; k++) if (assign[k] === 1) mineCount[k]++;
        return;
      }
      for (const v of [0, 1]) {
        assign[i] = v;
        for (const ci of touches[i]) { sums[ci] += v; left[ci]--; }
        if (fits(i)) rec(i + 1);
        for (const ci of touches[i]) { sums[ci] -= v; left[ci]++; }
        if (capped) return;
      }
      assign[i] = -1;
    };
    rec(0);
    }
    const compInfo = { cells: ids, solutions, capped, size: local.length };
    components.push(compInfo);
    for (let k = 0; k < size; k++) {
      probability.set(ids[k], capped ? NaN : solutions ? mineCount[k] / solutions : NaN);
    }
  }

  // 不在任何约束里的未知格：只能用全局先验
  const prior = unknown.size ? 0.3 : NaN;
  for (const id of unknown) if (!probability.has(id) && !certainSafe.has(id) && !certainThreat.has(id)) probability.set(id, prior);

  return {
    live, known, unknown, constraints, residual, components,
    certainSafe, certainThreat, probability, contradiction,
    certainCount: certainSafe.size + certainThreat.size,
    unknownCount: unknown.size,
  };
}

/** 某格是威胁的概率（0..1）。确定结论优先。 */
export function threatProbability(k, id) {
  if (k.certainThreat.has(id)) return 1;
  if (k.certainSafe.has(id)) return 0;
  const p = k.probability.get(id);
  return Number.isFinite(p) ? p : 0.3;
}

/** 标记这一格值不值：能新增多少条约束（新覆盖多少未知格）。 */
export function markValue(k, board, cellId, mode = 'neighbors8') {
  const cell = board.find((c) => c.id === cellId);
  if (!cell || cell.marked) return -Infinity;
  const near = k.live.filter((o) => nearOf(cell, o, mode));
  const unknownNear = near.filter((o) => !k.known.has(o.id));
  if (!unknownNear.length) return -Infinity;
  const alreadyConstrained = unknownNear.filter((o) => k.probability.has(o.id) && k.probability.get(o.id) !== 0.3).length;
  return unknownNear.length * 3 - alreadyConstrained;
}

/** 查验这一格值不值：它在多少条约束里、概率多接近 0.5（最不确定的格子最有价值）。 */
export function inspectValue(k, cellId) {
  if (k.known.has(cellId) || k.certainSafe.has(cellId) || k.certainThreat.has(cellId)) return -Infinity;
  const p = threatProbability(k, cellId);
  const degree = k.constraints.filter((c) => c.ids.has(cellId)).length;
  return degree * 2 + (1 - Math.abs(p - 0.5) * 2) * 3;
}
