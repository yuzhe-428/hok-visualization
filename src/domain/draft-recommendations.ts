import { assignDraftLanes, draftLaneCoverage, teamLimit } from './draft.ts';
import { heightCeiling, pairEvidence, type CandidateRelation, type PairEvidence, type RelationKind } from './draft-relations.ts';
import { lanes, type Draft, type Hero, type HeroId, type Lane, type RelationData } from './model.ts';

export type Recommendations = Record<RelationKind, Hero[]>;
export type RecommendationLane = Lane | 'pending' | 'all';
export type LaneGain = { lane: Lane; opened: Lane };

const phases = [
  { label: '先抢', popularity: 4, lane: 1, synergy: 2, counter: 0.6, safety: 0.6 },
  { label: '补强', popularity: 2, lane: 3, synergy: 2.2, counter: 1.5, safety: 1 },
  { label: '反制', popularity: 1, lane: 2, synergy: 1.6, counter: 3.5, safety: 1.6 },
];

export function pickPhase(allyCount: number) {
  return phases[allyCount < 2 ? 0 : allyCount === 2 ? 1 : 2];
}

function normalizeEffect(value: number | null) {
  return value == null ? null : (1 + Math.max(-1, Math.min(1, value / heightCeiling))) / 2;
}

function weightedEffect(records: readonly PairEvidence[], weight: (pair: PairEvidence) => number) {
  let total = 0;
  let contribution = 0;
  for (const pair of records) {
    const influence = weight(pair);
    total += influence;
    contribution += pair.effect * influence;
  }
  return total ? contribution / total : null;
}

function weightedScore(factors: Array<[weight: number, value: number | null]>) {
  let total = 0;
  let score = 0;
  for (const [weight, value] of factors) {
    if (value == null) continue;
    total += weight;
    score += weight * value;
  }
  return total ? score / total : 0;
}

function findLaneGains(team: Hero[], assigned: ReadonlyMap<Lane, Hero>, candidates: Hero[], positions?: Draft['positions']) {
  const gains = new Map<HeroId, LaneGain>();
  if (team.length >= teamLimit) return gains;
  for (const hero of candidates) {
    const after = assignDraftLanes([...team, hero], positions);
    if (after.size <= assigned.size) continue;
    const lane = lanes.find((entry) => after.get(entry)?.id === hero.id);
    const opened = lanes.find((entry) => after.has(entry) && !assigned.has(entry));
    if (lane && opened) gains.set(hero.id, { lane, opened });
  }
  return gains;
}

export function getDraftRecommendations({ candidates, ally, enemy, relations, data, popularity, positions, laneScope = 'all' }: {
  candidates: Hero[];
  ally: Hero[];
  enemy: Hero[];
  relations: ReadonlyMap<HeroId, CandidateRelation>;
  data: RelationData;
  popularity: ReadonlyMap<HeroId, number>;
  positions?: Draft['positions'];
  laneScope?: RecommendationLane;
}) {
  const phase = pickPhase(ally.length);
  const coverage = draftLaneCoverage(ally, enemy, positions);
  const allyGains = findLaneGains(ally, coverage.ally, candidates, positions);
  const enemyGains = findLaneGains(enemy, coverage.enemy, candidates, positions);
  const scoped = laneScope === 'pending' || laneScope === 'all'
    ? candidates : candidates.filter((hero) => hero.lanes.includes(laneScope));
  const heat = (id: HeroId) => popularity.get(id) ?? 0.5;
  const rows = scoped.map((hero) => {
    const relation = relations.get(hero.id)!;
    const attack = weightedEffect(relation.counter.evidence, ({ anchor }) => 1 + heat(anchor));
    const reverse = enemy.flatMap(({ id }) => {
      const record = pairEvidence(data, 'opponents', id, hero.id);
      return record ? [record] : [];
    });
    const exposure = weightedEffect(reverse, ({ perspective }) => 1 + heat(perspective));
    const scores: Record<RelationKind, number> = {
      synergy: weightedScore([
        [phase.popularity, heat(hero.id)],
        [phase.lane, ally.length >= teamLimit ? null : Number(allyGains.has(hero.id))],
        [phase.synergy, normalizeEffect(relation.synergy.value)],
        [phase.counter, normalizeEffect(attack)],
        [phase.safety, normalizeEffect(exposure == null ? null : -exposure)],
      ]),
      threat: 0.85 * normalizeEffect(relation.red)! + 0.15 * heat(hero.id),
      counter: attack ?? -Infinity,
    };
    return { hero, relation, scores };
  });

  const top = (kind: RelationKind, eligible: (relation: CandidateRelation) => boolean) => {
    const gains = kind === 'threat' ? enemyGains : allyGains;
    return rows.filter(({ hero, relation }) => eligible(relation) && (laneScope !== 'pending' || gains.has(hero.id)))
      .sort((a, b) => b.scores[kind] - a.scores[kind] || a.hero.id - b.hero.id)
      .slice(0, 3).map(({ hero }) => hero);
  };

  const lists: Recommendations = {
    synergy: top('synergy', (relation) => !ally.length || relation.blue > 0),
    threat: top('threat', (relation) => relation.red > 0),
    counter: top('counter', (relation) => relation.counterMarked),
  };
  return { lists, coverage, allyGains, enemyGains };
}
