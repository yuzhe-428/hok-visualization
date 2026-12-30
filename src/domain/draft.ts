import { lanes, zoneNames, zones, type Draft, type Hero, type HeroId, type Lane, type Zone } from './model.ts';

export const emptyDraft: Draft = { ally: [], enemy: [], ban: [] };
export const initialDraft = { draft: emptyDraft, history: [] };
export const teamLimit = 5;

interface DraftState {
  draft: Draft;
  history: Draft[];
}

export type DraftAction =
  | { type: 'place'; id: HeroId; zone: Zone; banLimit: number }
  | { type: 'remove'; id: HeroId }
  | { type: 'reset' }
  | { type: 'replace'; draft: Draft }
  | { type: 'undo' };

export function zoneOf(draft: Draft, id: HeroId) {
  return zones.find((zone) => draft[zone].includes(id));
}

export function withDraftLanes(hero: Hero): Hero {
  const directory = hero.directoryPlacement?.split(/[/／、]/u).map((value) => value.trim());
  const additional = lanes.filter((lane) => directory?.includes(lane) && !hero.lanes.includes(lane));
  return additional.length ? { ...hero, lanes: [...hero.lanes, ...additional] } : hero;
}

export function assignDraftLanes(heroes: readonly Hero[], positions: Draft['positions'] = {}) {
  const assigned = new Map<Lane, Hero>();
  const locked = new Set<HeroId>();
  for (const hero of heroes) {
    const lane = lanes[positions[hero.id] ?? -1];
    if (lane && hero.lanes.includes(lane) && !assigned.has(lane)) {
      assigned.set(lane, hero);
      locked.add(hero.id);
    }
  }

  function fit(hero: Hero, visited: Set<Lane>): boolean {
    const open = hero.lanes.find((lane) => !visited.has(lane) && !assigned.has(lane));
    if (open) {
      assigned.set(open, hero);
      return true;
    }
    for (const lane of hero.lanes) {
      if (visited.has(lane)) continue;
      visited.add(lane);
      const occupant = assigned.get(lane);
      if (occupant && !locked.has(occupant.id) && fit(occupant, visited)) {
        assigned.set(lane, hero);
        return true;
      }
    }
    return false;
  }

  for (const hero of heroes) if (!locked.has(hero.id)) fit(hero, new Set());
  return assigned;
}

export function draftLaneCoverage(allies: readonly Hero[], opponents: readonly Hero[], positions?: Draft['positions']) {
  const ally = assignDraftLanes(allies, positions);
  const enemy = assignDraftLanes(opponents, positions);
  const shared = new Set(lanes.filter((lane) => ally.has(lane) && enemy.has(lane)));
  return { ally, enemy, shared };
}

export const zoneLimit = (zone: Zone, banLimit: number) => zone === 'ban' ? banLimit : teamLimit;

// The relation data uses compact lists. Keep the selected lane or ban slot separately.
export function draftSlots(draft: Draft, zone: Zone, banLimit: number, roster: ReadonlyMap<HeroId, Hero>) {
  const slots = Array<HeroId | null>(zoneLimit(zone, banLimit)).fill(null);
  if (zone === 'ban') {
    for (const id of draft.ban) {
      const index = draft.positions?.[id];
      if (index != null && slots[index] === null) slots[index] = id;
    }
  } else {
    const team = draft[zone].map(id => roster.get(id)!);
    for (const [lane, hero] of assignDraftLanes(team, draft.positions)) {
      slots[lanes.indexOf(lane)] = hero.id;
    }
  }
  // Existing free-form drag selections can contain two heroes from the same lane.
  for (const id of draft[zone]) {
    if (slots.includes(id)) continue;
    const index = slots.indexOf(null);
    if (index !== -1) slots[index] = id;
  }
  return slots;
}

export function setDraftSlot(draft: Draft, zone: Zone, index: number, hero: Hero | null,
  banLimit: number, roster: ReadonlyMap<HeroId, Hero>): Draft {
  const slots = draftSlots(draft, zone, banLimit, roster);
  const previous = slots[index];
  if (previous === undefined || previous === (hero?.id ?? null)) return draft;
  if (hero && (zoneOf(draft, hero.id) || (zone !== 'ban' && !hero.lanes.includes(lanes[index])))) return draft;
  slots[index] = hero?.id ?? null;
  const positions = { ...draft.positions };
  if (previous != null) delete positions[previous];
  if (zone === 'ban') {
    slots.forEach((id, i) => { if (id != null) positions[id] = i; });
  } else if (hero) {
    positions[hero.id] = index;
  }
  return { ...draft, [zone]: slots.filter(id => id != null), positions };
}

export type DraftSide = 'ally' | 'enemy';

export function importLineup(draft: Draft, lineup: readonly (HeroId | null)[],
  banLimit: number, roster: ReadonlyMap<HeroId, Hero>, target: DraftSide = 'ally'): Draft {
  const incoming = lineup.filter((id): id is HeroId => id != null);
  const ids = new Set(incoming);
  if (!incoming.length || lineup.length !== lanes.length || ids.size !== incoming.length ||
      lineup.some((id, i) => id != null && !roster.get(id)?.lanes.includes(lanes[i]))) return draft;
  if (draft[target].length === incoming.length && lineup.every((id, i) =>
      id == null || (draft[target].includes(id) && draft.positions?.[id] === i))) return draft;

  const other = target === 'ally' ? 'enemy' : 'ally';
  const positions = { ...draft.positions };
  for (const id of draft[target]) delete positions[id];
  // Pin the other team's surviving picks to their original lanes when heroes move.
  for (const zone of [other, 'ban'] as const) {
    if (!draft[zone].some(id => ids.has(id))) continue;
    draftSlots(draft, zone, banLimit, roster).forEach((id, i) => {
      if (id != null && !ids.has(id)) positions[id] = i;
    });
  }
  lineup.forEach((id, i) => { if (id != null) positions[id] = i; });
  return { ...draft, [target]: incoming, [other]: draft[other].filter(id => !ids.has(id)),
    ban: draft.ban.filter(id => !ids.has(id)), positions };
}

export function placeProblem(draft: Draft, id: HeroId, zone: Zone, banLimit: number) {
  if (draft[zone].includes(id)) return '该英雄已在' + zoneNames[zone] + '区';
  if (draft[zone].length >= zoneLimit(zone, banLimit)) return zoneNames[zone] + '区槽位已满';
  return null;
}

function remove(draft: Draft, id: HeroId): Draft {
  const zone = zoneOf(draft, id);
  if (!zone) return draft;
  const next = { ...draft, [zone]: draft[zone].filter((item) => item !== id) };
  if (next.positions?.[id] != null) {
    next.positions = { ...next.positions };
    delete next.positions[id];
  }
  return next;
}

function remember(state: DraftState, draft: Draft): DraftState {
  return { draft, history: [...state.history.slice(-79), state.draft] };
}

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'place': {
      if (placeProblem(state.draft, action.id, action.zone, action.banLimit)) return state;
      const draft = remove(state.draft, action.id);
      return remember(state, { ...draft, [action.zone]: [...draft[action.zone], action.id] });
    }
    case 'remove':
      return zoneOf(state.draft, action.id) ? remember(state, remove(state.draft, action.id)) : state;
    case 'reset':
      return zones.some((zone) => state.draft[zone].length) ? remember(state, emptyDraft) : state;
    case 'replace':
      return state.draft === action.draft ? state : remember(state, action.draft);
    case 'undo': {
      const previous = state.history.at(-1);
      return previous ? { draft: previous, history: state.history.slice(0, -1) } : state;
    }
  }
}
