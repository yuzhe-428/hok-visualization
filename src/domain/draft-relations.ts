import { mean } from './analytics.ts';
import type { Draft, HeroId, RelationData } from './model.ts';

export const relationKinds = ['synergy', 'threat', 'counter'] as const;
export type RelationKind = typeof relationKinds[number];
export type Coverage = 'waiting' | 'missing' | 'partial' | 'complete';

export interface PairEvidence {
  anchor: HeroId;
  perspective: HeroId;
  rate: number;
  baseline: number;
  matches: number;
  effect: number;
}

export interface RelationMetric {
  value: number | null;
  evidence: PairEvidence[];
  missing: HeroId[];
  coverage: Coverage;
  expected: number;
  selfExcluded: boolean;
}

export interface CandidateRelation extends Record<RelationKind, RelationMetric> {
  blue: number;
  red: number;
  counterMarked: boolean;
  hasCoverageGap: boolean;
  lift: number;
}

export const smoothingMatches = 300;
export const evidenceFloor = 0.005;
export const counterFloor = 0.01;
export const heightCeiling = 0.05;
export const highlightMatchMinimum = 200;

export function rankHeroPairs(data: RelationData, id: HeroId, kind: 'synergy' | 'opponents') {
  const direction = kind === 'synergy' ? -1 : 1;
  return Object.entries(data[kind][id] ?? {})
    .map(([other, [rate, matches]]) => ({ id: Number(other), rate, matches }))
    .filter((pair) => pair.id !== id && pair.matches > 0)
    .sort((a, b) => direction * (a.rate - b.rate) || b.matches - a.matches || a.id - b.id);
}

export function relationLift(strength: number) {
  return Math.sqrt(Math.min(1, Math.max(0, strength) / heightCeiling));
}

export function pairEvidence(data: RelationData, table: 'synergy' | 'opponents',
  perspective: HeroId, anchor: HeroId): PairEvidence | null {
  const entry = data[table][perspective]?.[anchor];
  const baseline = data.baselines[perspective];
  if (!entry || baseline == null || entry[1] <= 0) return null;
  const [rate, matches] = entry;
  const effect = (rate - baseline) * matches / (matches + smoothingMatches);
  return { anchor, perspective, rate, baseline, matches, effect };
}

function measure(id: HeroId, kind: RelationKind, references: HeroId[], data: RelationData): RelationMetric {
  const table = kind === 'synergy' ? 'synergy' : 'opponents';
  const evidence: PairEvidence[] = [];
  const missing: HeroId[] = [];
  const selfExcluded = references.includes(id);

  for (const anchor of references) {
    if (anchor === id) continue;
    // A threat is the loss from the ally's own baseline, so read the ally's directed row.
    const perspective = kind === 'threat' ? anchor : id;
    const other = kind === 'threat' ? id : anchor;
    const pair = pairEvidence(data, table, perspective, other);
    if (!pair) missing.push(anchor);
    else evidence.push(kind === 'threat' ? { ...pair, anchor, effect: -pair.effect } : pair);
  }

  const expected = evidence.length + missing.length;
  const coverage = !expected ? 'waiting'
    : !evidence.length ? 'missing'
    : missing.length ? 'partial'
    : 'complete';
  return { value: mean(evidence.map(({ effect }) => effect)), evidence, missing, coverage, expected, selfExcluded };
}

export function relationFor(id: HeroId, draft: Pick<Draft, 'ally' | 'enemy'>, data: RelationData): CandidateRelation {
  const synergy = measure(id, 'synergy', draft.ally, data);
  const threat = measure(id, 'threat', draft.ally, data);
  const counter = measure(id, 'counter', draft.enemy, data);
  const blue = synergy.value != null && synergy.value >= evidenceFloor ? synergy.value : 0;
  const red = threat.value != null && threat.value >= evidenceFloor ? threat.value : 0;
  const counterMarked = counter.value != null && counter.value >= counterFloor;
  const hasCoverageGap = [synergy, threat, counter].some((metric) => metric.missing.length > 0);
  return {
    synergy, threat, counter, blue, red, counterMarked, hasCoverageGap,
    lift: relationLift(Math.max(blue, red)),
  };
}
