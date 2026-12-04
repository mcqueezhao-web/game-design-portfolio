// 扫雷高手 + 会评估牌价值的自动玩家（v3）
//
// 三层：
//  1) 推理层 minesweeper.mjs：只用公开数字与已公开身份，算出每格"是威胁"的概率与确定结论；
//  2) 评估层 value.mjs：把每个动作换算成"期望分"（含误杀扣分与掉血的代价），并算牌组质量；
//  3) 构筑层（本文件）：招募看边际价值（这张牌比我牌组平均强吗）、驱逐用来删最弱的牌、
//     牌组越厚越谨慎——牌越杂，每夜抽到关键牌的概率越低。

import { definition, targetsFor, publicBoard } from '../../dist/src/core/queries.js';
import { rules } from '../../dist/src/config/rules.js';
import { characterAbility } from '../../dist/src/content/abilities.js';
import { playablePeople } from '../../dist/src/content/cards.js';
import { r6CardDefinitions } from '../../dist/src/content/cards-r6.js';
import { buildKnowledge, threatProbability, markValue, inspectValue } from './minesweeper.mjs';
import { VALUE, cardValue, deckQuality, hpValue, killEV, recruitEV, protectEV } from './value.mjs';
import { archetypeVector, topArchetypes } from '../../dist/src/core/archetypes.js';

function targets(s, cardId) {
  const d = definition(s, cardId);
  if (!d) return [];
  if (['draw', 'drawBonus', 'schedule'].includes(d.effect)) return [];
  return targetsFor(s, d, cardId);
}

/** 招募这张牌能得到什么：按"该人物当前阶段"的能力估值（R6 牌表优先，旧表兜底） */
function recruitGain(cell) {
  if (!cell?.personId) return 12;
  const meta = playablePeople.find((p) => p.id === cell.personId);
  const tpl = meta?.cardId;
  if (tpl && r6CardDefinitions[tpl]) {
    const d = r6CardDefinitions[tpl];
    const base = VALUE[d.effect] ?? 10;
    const stage = [0, 1.0, 1.35, 1.8][Math.min(3, cell.stage ?? 1)] ?? 1;
    return base * stage;
  }
  try {
    const d = characterAbility(cell.personId, cell.stage ?? 1);
    const base = VALUE[d?.effect] ?? 10;
    const stage = [0, 1.0, 1.35, 1.8][Math.min(3, cell.stage ?? 1)] ?? 1;
    return base * stage;
  } catch { return 12; }
}

function cardPlan(s, cardId, k, field = false) {
  const envGate = Number(process.env.KILL_GATE); // 实验旋钮：固定赌杀阈值（不设则用自适应）
  const d = definition(s, cardId);
  if (!d) return null;
  const list = field || ['field', 'continuous'].includes(d.timing) ? [] : targets(s, cardId);
  const dq = deckQuality(s);

  switch (d.effect) {
    case 'kill': {
      let best = null, bestV = 0;
      // 自适应赌杀阈值（实测 0.85 固定优于 0.60 固定：+3.3pt）：0.8 中段 / 0.65 末钟
      let gate = s.health <= 3 ? 0.85 : (s.round >= s.maxRounds - 1 ? 0.65 : 0.8);
      if (envGate) gate = envGate;
      // 本夜末钟 + 濒死：赌 0.55 也强过"必死的漏 Threat 伤害"
      if (s.health <= 2 && s.round >= s.maxRounds - 1) gate = Math.min(gate, 0.55);
      for (const id of list) {
        const sure = k.certainThreat.has(id);
        const p = sure ? 1 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!sure && p < gate) continue;
        const ev = killEV(p, s);
        if (ev > bestV) { bestV = ev; best = id; }
      }
      return best ? { id: best, value: bestV } : null;
    }
    case 'banish': {
      // 棋盘驱逐：确定威胁时等于"无条件清场"，引擎当前不给分，价值按"省下一次漏 Threat"
      let best = null, bestV = 0;
      let gate = s.health <= 3 ? 0.85 : 0.75;
      if (envGate) gate = envGate;
      if (s.health <= 2 && s.round >= s.maxRounds - 1) gate = 0.55;
      for (const id of list) {
        const sure = k.certainThreat.has(id);
        const p = sure ? 1 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!sure && p < gate) continue;
        const ev = p * 14 - (1 - p) * (hpValue(s) * 0.5);
        if (ev > bestV) { bestV = ev; best = id; }
      }
      return best ? { id: best, value: bestV } : null;
    }
    case 'purge': {
      // 删牌：把手牌/牌堆里最弱的一张永久移除，提升牌组质量
      if (!list.length) return null;
      const scored = list.map((id) => ({ id, v: cardValue(s, id) })).sort((a, b) => a.v - b.v);
      const worst = scored[0];
      const thinGain = Math.max(0, dq.mean - worst.v);
      return { id: worst.id, value: 6 + thinGain };
    }
    case 'mark': {
      // 覆盖优先（扫雷教义：先插旗/翻格铺满前沿，再谈推理）——只要还有没标记的在场者，
      // 标记就几乎永远值得打，这能让"确定性结论"提前 1–2 个钟声到来。
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const cell = s.board.find((c) => c.id === id);
        let v = 12;
        if (cell && !cell.marked) v += 14; else if (cell) v -= 10; // 已标记的格子价值大减
        if (cell) {
          const nb = s.board.filter((c) => c.present && !c.marked && Math.abs(c.x - cell.x) <= 1 && Math.abs(c.y - cell.y) <= 1);
          v += Math.min(12, nb.length * 3);
        }
        if (v > bestV) { bestV = v; best = id; }
      }
      if (!best) return null;
      return { id: best, value: bestV };
    }
    case 'inspect': {
      // 查验 = 把"概率"变成"引擎承认的身份"，从而解锁只认 known/threat/safe 的牌。
      // 标记覆盖率越高，查验越值得（数字已经铺满，点破身份就能动手）。
      const coverage = coverageOf(s);
      const enable = enablerBonus(s, k);
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const p = threatProbability(k, id);
        const extreme = Number.isFinite(p) ? Math.abs(p - 0.5) * 2 : 0.5;
        const v = inspectValue(k, id) + extreme * 20 + coverage * 14 + enable * (k.certainThreat.size === 0 ? 1 : 0.5);
        if (v > bestV) { bestV = v; best = id; }
      }
      return best ? { id: best, value: 6 + Math.min(34, bestV) } : null;
    }
    case 'recruit': {
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const cell = s.board.find((c) => c.id === id);
        const safe = k.certainSafe.has(id);
        const p = safe ? 0 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!safe && p > 0.2) continue; // 招募错人 = 扣分 + 掉血，宁可不招
        const gain = recruitGain(cell);
        let ev = recruitEV(p, s, gain);
        // 构筑判断：这张牌比我牌组平均强多少（边际价值）；牌组太厚时更挑剔
        ev += (gain - dq.mean) * (dq.n >= 14 ? 0.9 : 0.45);
        if (ev > bestV) { bestV = ev; best = id; }
      }
      return best && bestV > 0 ? { id: best, value: bestV } : null;
    }
    case 'protect': {
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const safe = k.certainSafe.has(id);
        const p = safe ? 0 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!safe && p > 0.2) continue; // 保护错人同样要掉血
        const ev = protectEV(p, s) + (s.round >= s.maxRounds - 1 ? 18 : 0);
        if (ev > bestV) { bestV = ev; best = id; }
      }
      return best && bestV > 0 ? { id: best, value: bestV } : null;
    }
    case 'swap': {
      // 刺客：交换两名相邻角色并击杀其中 N 名（Base 2）——按击杀期望估值
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const sure = k.certainThreat.has(id);
        const p = sure ? 1 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!sure && p < 0.72) continue;
        const ev = killEV(p, s);
        if (ev > bestV) { bestV = ev; best = id; }
      }
      return best && bestV > 0 ? { id: best, value: bestV } : null;
    }
    case 'draw': return { id: null, value: VALUE.draw + dq.mean * 0.25 };
    case 'drawBonus': return { id: null, value: VALUE.drawBonus };
    case 'schedule': {
      if (!s.draw.length) return null;
      const top = s.draw.slice(0, Math.min(3, s.draw.length));
      const bestTop = Math.max(...top.map((id) => cardValue(s, id)));
      const ev = bestTop - dq.mean;
      return ev > 2 ? { id: null, value: ev } : null;
    }
    case 'recover': return { id: null, value: VALUE.recover };
    default: return null;
  }
}

function enablerBonus(s, k) {
  let bonus = 0;
  for (const id of s.hand) {
    const d = definition(s, id);
    if (!d) continue;
    if ((d.effect === 'kill' || d.effect === 'banish') && ['threat', 'known'].includes(d.target)) bonus += 10;
    if (d.effect === 'recruit' && ['safe', 'known'].includes(d.target)) bonus += 6;
  }
  return Math.min(36, bonus);
}

/** 在场者中已标记的比例（标记覆盖率先行策略的参照） */
function coverageOf(s) {
  const present = s.board.filter((c) => c.present);
  if (!present.length) return 1;
  return present.filter((c) => c.marked).length / present.length;
}

function bestPlay(s, k) {
  const plans = [];
  for (const id of s.hand) {
    const plan = cardPlan(s, id, k);
    if (plan) plans.push({ cardId: id, ...plan, field: false });
  }
  for (const id of s.field) {
    const d = definition(s, id);
    if (!d?.active || s.usedField[id] === s.round) continue;
    const plan = cardPlan(s, id, k, true);
    if (plan) plans.push({ cardId: id, ...plan, field: true });
  }
  plans.sort((a, b) => b.value - a.value || String(a.cardId).localeCompare(String(b.cardId)));
  return plans[0] ?? null;
}

// 无目标型"必可打"的牌（不挑目标、不会造成伤害）：预算浪费的最后兜底
const UTILITY_EFFECTS = ['draw', 'drawBonus', 'refillDraw', 'discardDraw', 'heal', 'yellowToTop', 'doubleNext', 'schedule', 'recover'];
function utilityPlay(s) {
  for (const id of s.hand) {
    const d = definition(s, id);
    if (d && UTILITY_EFFECTS.includes(d.effect) && (d.effect !== 'heal' || s.health < s.maxHealth)) {
      return { cardId: id, field: false };
    }
  }
  for (const id of s.field) {
    const d = definition(s, id);
    if (d?.active && s.usedField[id] !== s.round && UTILITY_EFFECTS.includes(d.effect)) {
      return { cardId: id, field: true };
    }
  }
  return null;
}

function pickTarget(s, cardId, k) {
  const d = definition(s, cardId);
  const list = targetsFor(s, d, cardId);
  if (!list.length) return null;
  const plan = cardPlan(s, cardId, k);
  if (plan?.id && list.includes(plan.id)) return plan.id;
  switch (d.effect) {
    case 'kill': case 'banish': case 'swap': {
      let best = null, bestV = -Infinity;
      for (const id of list) {
        const sure = k.certainThreat.has(id);
        const p = sure ? 1 : threatProbability(k, id);
        if (!Number.isFinite(p)) continue;
        if (!sure && p < 0.72) continue; // 不确定就绝不出手：杀掉好人 = 掉血
        const v = killEV(p, s);
        if (v > bestV) { bestV = v; best = id; }
      }
      return best;
    }
    case 'recruit': {
      const scored = list.map((id) => {
        const cell = s.board.find((c) => c.id === id);
        const p = k.certainSafe.has(id) ? 0 : threatProbability(k, id);
        if (!Number.isFinite(p) || (!k.certainSafe.has(id) && p > 0.2)) return { id, v: -Infinity };
        return { id, v: recruitEV(p, s, recruitGain(cell)) };
      }).sort((a, b) => b.v - a.v);
      return scored[0] && scored[0].v > -Infinity ? scored[0].id : null;
    }
    case 'protect': {
      const scored = list.map((id) => {
        const p = k.certainSafe.has(id) ? 0 : threatProbability(k, id);
        if (!Number.isFinite(p) || (!k.certainSafe.has(id) && p > 0.2)) return { id, v: -Infinity };
        return { id, v: protectEV(p, s) };
      }).sort((a, b) => b.v - a.v);
      return scored[0] && scored[0].v > -Infinity ? scored[0].id : null;
    }
    case 'mark': return [...list].sort((a, b) => markValue(k, s.board, b) - markValue(k, s.board, a))[0];
    case 'inspect': return [...list].sort((a, b) => inspectValue(k, b) - inspectValue(k, a))[0];
    default: return list[0];
  }
}

function choiceTask(s, k) {
  const p = s.phase;
  const remaining = p.options.filter((id) => !p.selected.includes(id));
  if (remaining.includes('action:no') && remaining.includes('action:recruit')) {
    return k.certainSafe.size >= k.certainThreat.size ? 'action:recruit' : 'action:no';
  }
  const kind = p.task?.kind ?? '';
  // 抉择牌（如"警长决断：击杀或保护"）
  if (remaining.every((id) => String(id).startsWith('action:'))) {
    if (remaining.includes('action:kill') && remaining.includes('action:protect')) {
      // 有确定威胁就杀，否则保护已知安全的人
      if (k.certainThreat.size > 0) return 'action:kill';
      if (k.certainSafe.size > 0) return 'action:protect';
      return remaining[0];
    }
    if (remaining.includes('action:yes')) return 'action:yes';
    return remaining[0];
  }
  const rank = (ids) => {
    if (kind === 'killMany' || (kind === 'applyMany' && p.task?.ability?.effect === 'kill')) {
      return ids.map((id) => [id, k.certainThreat.has(id) ? 2 : threatProbability(k, id)]).sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    if (['markMany', 'pairMark'].includes(kind)) {
      return ids.map((id) => [id, markValue(k, s.board, id)]).sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    if (kind === 'purgeApply' || kind === 'judgeDraw') {
      return ids.map((id) => [id, cardValue(s, id)]).sort((a, b) => a[1] - b[1])[0]?.[0];
    }
    return ids.map((id) => [id, inspectValue(k, id)]).sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  if (p.selected.length >= p.min && (p.selected.length >= p.max || !remaining.length)) return null;
  const pick = rank(remaining);
  return pick ?? (p.selected.length >= p.min ? null : remaining[0] ?? null);
}

/** L3 全知知识：直接读引擎真实身份（仅 CHEAT=1 调试用，验证数值难度天花板） */
function cheatKnowledge(s) {
  const certainThreat = new Set(), certainSafe = new Set(), known = new Set(), live = [];
  for (const c of s.board) {
    if (!c.present || !c.identity) continue;
    live.push(c);
    if (c.identity === 'threat') certainThreat.add(c.id); else certainSafe.add(c.id);
  }
  const probability = new Map();
  for (const c of s.board) if (c.present) probability.set(c.id, c.identity === 'threat' ? 1 : 0);
  return { certainThreat, certainSafe, probability, contradiction: false, known, live, constraints: [] };
}

export function decide(s) {
  const p = s.phase;
  if (p.kind === 'complete' || p.kind === 'failed') return null;
  if (p.kind === 'opening') return { type: 'advanceOpening' };
  if (p.kind === 'result') return { type: 'continue' };
  if (p.kind === 'regionSelect') {
    // 按流派向量选地区：K→北区 G→西区 R→东区 E/X→南区
    const regionKey = { K: '北区', G: '西区', R: '东区', E: '南区', X: '南区' };
    const vec = archetypeVector(s.cards, (t) => 'common');
    const tops = topArchetypes(vec);
    for (const k of tops) if (regionKey[k]) return { type: 'pickRegion', region: regionKey[k] };
    return { type: 'pickRegion', region: '北区' };
  }
  if (p.kind === 'day') {
    // 白天（面试版 v1）：bot 贪心——先回血，再定向招募击杀牌，再买证物（全局被动）。
    const day = s.day;
    if (!day) return { type: 'endDay' };
    if (s.health <= s.maxHealth - 2 && day.gold >= 60) return { type: 'healBuilding' };
    const killer = [...s.hand, ...s.draw, ...s.discard].find((id) => {
      const d = definition(s, id);
      return d?.effect === 'kill' || d?.killAfterSwap || (d?.modes ?? []).some(m => m.effect === 'kill');
    });
    if (!killer && day.gold >= 45) {
      const slots = day.recruitSlots ?? [];
      let best = -1;
      for (let i = 0; i < slots.length; i++) {
        const entry = slots[i]; if (!entry) continue;
        const [tid] = entry.split(':');
        const d = r6CardDefinitions[tid];
        if (d && (d.effect === 'kill' || d.killAfterSwap)) { best = i; break; }
      }
      if (best >= 0) return { type: 'recruitDirected', slotIndex: best };
    }
    // 事件：mobilization（击杀抽 1）/ informant（+1 标记）在金币富余时是纯增益
    if (day.gold >= 60 && (day.eventsTaken ?? 0) < (rules.day.eventsMaxTaken ?? 2)) {
      const owned = day.relics ?? [];
      if (!owned.includes('townChronicle')) return { type: 'useEvent', eventId: 'westInformant' };
    }
    const relicOrder = ['oldMap', 'hawkGlass', 'bloodMark', 'hourglass', 'lifeTalisman', 'pigeon', 'ironMedal', 'exileOrder', 'mayorWrit'];
    for (const rid of relicOrder) {
      const owned = (day.relics ?? []).includes(rid);
      const price = rules.day.relicPrices[rid];
      if (!owned && price && day.gold >= price) return { type: 'buyRelic', relicId: rid };
    }
    if (day.gold >= 55 && s.hand.length > 4) return { type: 'archiveUpgrade', cardId: s.hand[0] };
    return { type: 'endDay' };
  }
  if (p.kind === 'maintenance') {
    // 夜末维护：只删 1–2 张最弱的牌（模板 +1 阶），绝不清空牌库——牌库太薄会让
    // 击杀/信息牌周转不过来（N5 实测出牌只剩 5.4 次/夜就是因为被清到 5 张）。
    const budget = globalThis.__MAINT_BUDGET ?? 2;
    const done = (s.lastResult?.expelled ?? []).length;
    const deck = [...s.hand, ...s.draw, ...s.discard];
    // 实验结论（P11）：保底 12 张最优（12→40.0% / 8→35.5% / 16→38.7% / 5→25.3%）
    const floor = Number(process.env.MAINT_FLOOR) || Math.max(rules.deckMinSize, 12);
    if (done >= budget || deck.length <= floor) return { type: 'endMaintenance' };
    const ranked = deck
      .map((id) => ({ id, v: cardValue(s, id), c: definition(s, id)?.color ?? 'green' }))
      .sort((a, b) => a.v - b.v || a.id.localeCompare(b.id));
    if (!ranked.length) return { type: 'endMaintenance' };
    return { type: 'expelDeck', cardId: ranked[0].id };
  }

  // L3 全知模式（CHEAT=1）：身份全知，用于测"当前数值下的难度天花板"，排除信息因素。
  const k = process.env.CHEAT === '1' ? cheatKnowledge(s) : buildKnowledge(publicBoard(s));

  if (p.kind === 'discard') {
    // 钟末只弃手牌；夜末可弃手牌与站场牌。按 intent 取池，否则会给出非法目标而卡死。
    // 弃牌顺序 = 回抽顺序（FIFO：先弃先抽）：把高价值牌先弃，让它们下一钟先回来。
    const pool = p.intent === 'night' ? [...s.hand, ...s.field] : [...s.hand];
    if (!pool.length) return { type: p.intent === 'night' ? 'endNight' : 'endRound' };
    const scored = pool.map((id) => ({ id, v: cardValue(s, id) })).sort((a, b) => b.v - a.v);
    return { type: 'discard', cardId: scored[0].id };
  }
  if (p.kind === 'target') {
    const id = pickTarget(s, p.cardId, k);
    return id ? { type: 'target', targetId: id } : { type: 'cancel' };
  }
  if (p.kind === 'choice') {
    const pick = choiceTask(s, k);
    if (pick) return { type: 'target', targetId: pick };
    return { type: 'confirmChoice' };
  }
  if (p.kind === 'playing') {
    const cap = globalThis.__PLAYS_PER_CLOCK ?? 12;
    if ((s.playsThisRound ?? 0) >= cap) return { type: 'endRound' };
    if (s.playBlockedRound === s.round) {
      const activate = bestPlay({ ...s, hand: [] }, k);
      if (activate && activate.field && activate.value > 0) return { type: 'activate', cardId: activate.cardId };
      return { type: 'endRound' };
    }
    const best = bestPlay(s, k);
    if (best && best.value > 0) return { type: best.field ? 'activate' : 'play', cardId: best.cardId };
    // 兜底：手牌里还有"必可打"的牌（抽牌/回血/重排）就打出去，绝不白白结束本钟丢掉预算
    const util = utilityPlay(s);
    if (util) return { type: util.field ? 'activate' : 'play', cardId: util.cardId };
    return { type: 'endRound' };
  }
  return { type: 'endRound' };
}

export function knowledgeOf(s, board) {
  return buildKnowledge(board);
}
