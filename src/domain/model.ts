export const lanes = ['对抗路', '打野', '中路', '发育路', '游走'] as const;
export type Lane = typeof lanes[number];
export type HeroId = number;
export type Metric = 'pick' | 'win' | 'ban';
export type DurationSource = 'tianyuan' | 'susu';
export type Zone = 'ally' | 'enemy' | 'ban';
export type Draft = Record<Zone, HeroId[]> & { positions?: Partial<Record<HeroId, number>> };
export type Stage = 'meta' | 'draft' | 'lineup';

export const metricNames: Record<Metric, string> = {
  pick: '出场率', win: '胜率', ban: '禁用率',
};
export const metrics = Object.keys(metricNames) as Metric[];

export interface Hero {
  id: HeroId;
  baseId: HeroId;
  name: string;
  lanes: Lane[];
  directoryPlacement: string | null;
  pick: number;
  win: number;
  ban: number;
  contest: number;
  pickDelta: number | null;
}

export interface MetaData {
  schemaVersion: number;
  snapshot: string;
  collected: string;
  comparisonDate: string;
  history: { from: string; to: string; days: number };
  heroes: Hero[];
  durationSources: Record<DurationSource, {
    name: string;
    scope: string;
    date: string;
    intervals: string[];
  }>;
  sideDate: string;
}

export type PairRate = [win: number, matches: number];
export type PairTable = Record<HeroId, Record<HeroId, PairRate>>;
export interface RelationData {
  baselines: Record<HeroId, number>;
  synergy: PairTable;
  opponents: PairTable;
}

export interface DurationCell {
  win: number;
  share: number | null;
}
export type DurationTable = Record<HeroId, Array<DurationCell | null>>;
export type CombatMetric = 'effectiveDamage' | 'damagePerGold' | 'participation' | 'towerAssists' | 'objectiveAssists' | 'controlSeconds';

export interface ProfileData {
  durations: Record<DurationSource, DurationTable>;
  averageSeconds?: Record<HeroId, { won: number | null; lost: number | null }>;
  sides: Record<HeroId, { blue: number | null; red: number | null }>;
  combat?: {
    source: string;
    date: string;
    heroes: Record<HeroId, Partial<Record<CombatMetric, number>>>;
    controlEstimates?: Record<HeroId, { rank: number; seconds: number }>;
  };
}

export const zoneNames: Record<Zone, string> = { ally: '我方', enemy: '敌方', ban: '禁用' };
export const zoneColors: Record<Zone, string> = { ally: '#73bafa', enemy: '#f17d8e', ban: '#b7a0e4' };
export const zones = ['ally', 'enemy', 'ban'] as const;
