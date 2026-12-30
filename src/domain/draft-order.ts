import { draftReducer, draftSlots, placeProblem, setDraftSlot, zoneOf } from './draft.ts';
import { zoneNames, type Draft, type Hero, type HeroId, type Zone } from './model.ts';

type Side = 'ally' | 'enemy';
type Phase = { round: number; ban: boolean; order: Side[] };

// 2026 赛事规则 6.1.1：一局四个阶段。内部按蓝方在前、红方在后存储，切换视角只影响显示和操作映射。
const phases: Phase[] = [
  { round: 1, ban: true,  order: ['ally', 'enemy', 'ally', 'enemy'] },
  { round: 1, ban: false, order: ['ally', 'enemy', 'enemy', 'ally', 'ally', 'enemy'] },
  { round: 2, ban: true,  order: ['enemy', 'ally', 'enemy', 'ally', 'enemy', 'ally'] },
  { round: 2, ban: false, order: ['enemy', 'ally', 'ally', 'enemy'] },
];

export function mapSide(side: Side, red: boolean): Side;
export function mapSide(side: Zone, red: boolean): Zone;
export function mapSide(side: Zone, red: boolean): Zone {
  if (!red || side === 'ban') return side;
  return side === 'ally' ? 'enemy' : 'ally';
}

export function fromPerspective(draft: Draft, red: boolean): Draft {
  return red ? { ...draft, ally: draft.enemy, enemy: draft.ally } : draft;
}

const makeSteps = (red: boolean) => phases.flatMap(({round, ban, order}, group) =>
  order.map(team => mapSide(team, red)).map((side, index) => ({
    side, group, zone: ban ? 'ban' as const : side,
    slot: ban ? (round === 1 ? 0 : 4) + index : null,
    phase: (round === 1 ? '第一轮' : '第二轮') + (ban ? '禁用' : '选人'),
    label: zoneNames[side] + (ban ? '禁用' : '选人'),
  }))
);
export const draftSteps = makeSteps(false);
const redSteps = makeSteps(true);
export const stepsFor = (red: boolean) => red ? redSteps : draftSteps;
export const banSides = draftSteps.filter(step => step.zone === 'ban').map(step => step.side);

export function stepIndex(draft: Draft) {
  return draft.ally.length + draft.enemy.length + draft.ban.length;
}

export function allowedSlot(draft: Draft, zone: Zone, slot: number, red = false) {
  const step = stepsFor(red)[stepIndex(draft)];
  return step?.zone === zone && (step.slot == null || step.slot === slot);
}

export function moveProblem(draft: Draft, id: HeroId, zone: Zone, banLimit: number, ordered: boolean, red = false) {
  if (ordered) {
    const step = stepsFor(red)[stepIndex(draft)];
    if (!step) return '本局禁选已完成';
    if (zoneOf(draft, id)) return '已锁定，撤销后可重新选择';
    if (step.zone !== zone) return '当前轮到' + step.label;
  }
  return placeProblem(draft, id, zone, banLimit);
}

type OrderedState = Parameters<typeof draftReducer>[0];
type OrderedAction = { type: 'undo' | 'reset' } | {
  type: 'choose'; zone: Zone; id: HeroId; slot?: number; roster: ReadonlyMap<HeroId, Hero>;
};

// All three input paths commit exactly one legal step. Undo restores its previous snapshot.
export function orderedDraftReducer(state: OrderedState, action: OrderedAction): OrderedState {
  if (action.type !== 'choose') return draftReducer(state, action);
  const { draft } = state;
  const { zone, id, slot, roster } = action;
  const hero = roster.get(id);
  const limit = banSides.length;
  if (!hero || moveProblem(draft, id, zone, limit, true)) return state;
  if (slot == null) return draftReducer(state, { type: 'place', id, zone, banLimit: limit });
  if (!allowedSlot(draft, zone, slot) || draftSlots(draft, zone, limit, roster)[slot] !== null) return state;
  const next = setDraftSlot(draft, zone, slot, hero, limit, roster);
  return draftReducer(state, { type: 'replace', draft: next });
}
