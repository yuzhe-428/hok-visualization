import { lanes, type Hero, type Lane, type Metric } from './model.ts';

export const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export const percentage = (value: number | null | undefined, digits = 2) =>
  value == null ? '—' : (value * 100).toFixed(digits) + '%';

export const points = (value: number | null | undefined, digits = 2) =>
  value == null ? '—' : (value > 0 ? '+' : '') + (value * 100).toFixed(digits) + ' pp';

export interface LaneShare {
  lane: Lane;
  count: number;
  share: number | null;
  displayShare: number | null;
}

export function summarizeLanes(heroes: Hero[]): LaneShare[] {
  const baseHeroes = heroes.filter(({ id, baseId }) => id === baseId);
  const totals = lanes.map((lane) => {
    const pool = baseHeroes.filter((hero) => hero.lanes[0] === lane);
    return { lane, count: pool.length, pickTotal: pool.reduce((sum, hero) => sum + hero.pick, 0) };
  });
  const totalPick = totals.reduce((sum, { pickTotal }) => sum + pickTotal, 0);
  if (totalPick === 0) {
    return totals.map(({ lane, count }) => ({ lane, count, share: null, displayShare: null }));
  }

  // Allocate hundredths of a percentage point by largest remainder.
  const displayUnits = 10_000;
  const shares = totals.map(({ lane, count, pickTotal }) => {
    const share = pickTotal / totalPick;
    const exactUnits = share * displayUnits;
    const units = Math.floor(exactUnits);
    return { lane, count, share, units, remainder: exactUnits - units };
  });
  const remaining = displayUnits - shares.reduce((sum, { units }) => sum + units, 0);
  const roundedUp = new Set([...shares].sort((a, b) => b.remainder - a.remainder)
    .slice(0, remaining).map(({ lane }) => lane));
  return shares.map(({ lane, count, share, units }) => ({
    lane, count, share, displayShare: (units + Number(roundedUp.has(lane))) / displayUnits,
  }));
}

export function rankHeroes(heroes: Hero[], metric: Metric) {
  return [...heroes].sort((a, b) => b[metric] - a[metric] || a.id - b.id);
}

export function percentRank(values: Array<number | null>, value: number | null) {
  if (value == null) return null;
  const present = values.filter((entry): entry is number => entry != null);
  if (present.length < 2) return 0.5;
  const lower = present.filter((entry) => entry < value).length;
  const equal = present.filter((entry) => entry === value).length;
  return Math.max(0, Math.min(1, (lower + (equal - 1) / 2) / (present.length - 1)));
}

export function shortHeroName(name: string) {
  const match = name.match(/^(.+?)[(（](.+)[)）]$/u);
  return match ? [match[1], match[2]] : [name];
}
