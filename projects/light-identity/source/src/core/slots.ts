// D27 slot / record 牌池模型。
// 两级 ID：slot（物理槽位，决定"这是一张什么牌的第几份"）/ record（slot × 阶段，决定"这份牌此刻是哪一版文本"）。
// 不变量：①每个 slot 在池中恰有 1 条 active record；②池内记录数 = slot 数；③可构造记录 = slots*3 − 起手*2。
import { deckModel } from '../config/lifecycle.js';

export type SlotStage = 1 | 2 | 3;

export interface Slot {
  readonly id: string;
  readonly templateId: string;
  readonly copy: number;
}

export interface SlotRecord {
  readonly id: string;
  readonly slotId: string;
  readonly templateId: string;
  readonly stage: SlotStage;
}

export interface SlotModel {
  readonly slots: readonly Slot[];
  /** 全部可构造记录（slot × 阶段），含起手专属的 Base 记录。 */
  readonly records: readonly SlotRecord[];
  /** 实际进入牌池的记录数：起手模板只保留 Base，所以 = records − 起手数 × (阶段数−1)。 */
  readonly constructible: readonly SlotRecord[];
  readonly starterSlots: number;
}

export interface SlotModelOptions {
  /** 模板列表（去重后的 templateId → 稀有度决定份数）。 */
  templates: readonly { id: string; copies: number }[];
  /** 起手专属模板：整局只开放 Base 阶段。 */
  starterTemplateIds: readonly string[] | Set<string>;
}

export function buildSlotModel(options: SlotModelOptions): SlotModel {
  const starter = new Set(options.starterTemplateIds);
  const slots: Slot[] = [];
  const records: SlotRecord[] = [];
  const constructible: SlotRecord[] = [];
  const seen = new Set<string>();
  for (const template of options.templates) {
    if (seen.has(template.id)) throw new Error(`slot 模型：模板重复 ${template.id}`);
    seen.add(template.id);
    if (!Number.isInteger(template.copies) || template.copies < 1) {
      throw new Error(`slot 模型：模板 ${template.id} 的副本数无效`);
    }
    for (let copy = 0; copy < template.copies; copy++) {
      const slotId = `${template.id}#${copy}`;
      slots.push({ id: slotId, templateId: template.id, copy });
      for (let stage = 1; stage <= deckModel.stageRecordsPerSlot; stage++) {
        const record: SlotRecord = {
          id: `${slotId}@${stage}`,
          slotId,
          templateId: template.id,
          stage: stage as SlotStage,
        };
        records.push(record);
        if (starter.has(template.id) && deckModel.starterExclusiveStages && stage > 1) continue;
        constructible.push(record);
      }
    }
  }
  return { slots, records, constructible, starterSlots: slots.filter(s => starter.has(s.templateId)).length };
}

/** 每个 slot 的 active record 只能是其中一条；这里校验"池内每 slot 恰一条"。 */
export function assertSlotModel(model: SlotModel): void {
  const bySlot = new Map<string, SlotRecord[]>();
  for (const record of model.constructible) {
    const list = bySlot.get(record.slotId) ?? [];
    list.push(record);
    bySlot.set(record.slotId, list);
  }
  if (bySlot.size !== model.slots.length) {
    throw new Error(`slot 模型：池内记录覆盖了 ${bySlot.size} 个 slot，应为 ${model.slots.length} 个。`);
  }
  for (const slot of model.slots) {
    const list = bySlot.get(slot.id) ?? [];
    if (list.length < 1) throw new Error(`slot 模型：slot ${slot.id} 没有可构造记录。`);
    const stages = new Set(list.map(r => r.stage));
    if (stages.size !== list.length) throw new Error(`slot 模型：slot ${slot.id} 阶段记录重复。`);
  }
}

/** 某 slot 当前应使用的 record（阶段封顶在 deckModel.stageRecordsPerSlot）。 */
export function activeRecord(model: SlotModel, slotId: string, stage: number): SlotRecord {
  const capped = Math.min(deckModel.stageRecordsPerSlot, Math.max(1, Math.floor(stage))) as SlotStage;
  const record = model.constructible.find(r => r.slotId === slotId && r.stage === capped);
  if (!record) throw new Error(`slot 模型：slot ${slotId} 不存在阶段 ${capped} 的可用记录。`);
  return record;
}
