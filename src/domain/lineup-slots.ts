import { lanes, type Hero, type HeroId } from './model.ts';

export type TeamSlots = (HeroId | null)[];
export type LineupState = { current: TeamSlots; history: TeamSlots[] };
export type LineupAction =
  | { type: 'choose'; slot: number; hero: Hero | null }
  | { type: 'clear' }
  | { type: 'undo' };

export function newLineup(): LineupState {
  return { current: lanes.map(() => null), history: [] };
}

export function lineupReducer(state: LineupState, action: LineupAction): LineupState {
  const { current, history } = state;
  if (action.type === 'undo') {
    const previous = history.at(-1);
    return previous ? { current: previous, history: history.slice(0, -1) } : state;
  }
  let next: TeamSlots;
  if (action.type === 'choose') {
    const { hero, slot } = action;
    if (!lanes[slot] || (hero && (!hero.lanes.includes(lanes[slot]) || current.includes(hero.id)))) return state;
    next = current.map((id, index) => index === slot ? hero?.id ?? null : id);
  } else if (action.type === 'clear') {
    next = newLineup().current;
  } else {
    return state;
  }
  if (current.every((id, index) => id === next[index])) return state;
  return { current: next, history: [...history.slice(-79), current] };
}
