import { arc, scaleLinear, path } from 'd3';
import { lanes, type Hero, type HeroId, type PairRate, type RelationData } from './model.ts';

export type Team = 'ally' | 'enemy';
export type Member = { id: HeroId; slot: number; team: Team; angle: number };
export type Link = { a: Member; b: Member; key: string; rate: number; count: number; strength: number; kind: Team | 'versus' };
export const rad = Math.PI / 180;
export const heatStart = 271;
export const heatEnd = 340;
export const nodeRadius = 227;
export const colors = ['#e58450','#bc785f','#39465e','#278b92','#67e6c2'];
export const heatColor = scaleLinear<string>().domain([.40,.45,.50,.55,.60]).range(colors).clamp(true);

export function polar(a: number, r: number) {
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
}
export function sector(a: number, b: number, inner: number, outer: number, corner = 0) {
  return arc().cornerRadius(corner)({startAngle:a, endAngle:b, innerRadius:inner, outerRadius:outer}) ?? '';
}
export const angleAt = (side: Team, i: number) => (side === 'ally' ? -1 : 1) * (40 + i * 25) * rad;
export function members(ids: (number | null)[], team: Team): Member[] {
  return ids.flatMap((id, slot) => id == null ? [] : [{ id, slot, team, angle:angleAt(team,slot) }]);
}

export function columns(heroes: Hero[]) {
  const gap = 2.1 * rad;
  const seam = 4.6 * rad;
  const width = (2 * Math.PI - gap * (lanes.length - 1) - seam) / heroes.length;
  let cursor = seam / 2;
  return lanes.map((lane, i) => {
    const row = heroes.filter(h => h.lanes[0] === lane).sort((a,b) => a.id - b.id);
    const start = cursor;
    const cells = row.map(hero => {
      const a = cursor;
      cursor += width;
      return { hero, a, b:cursor, mid:(a + cursor) / 2 };
    });
    const end = cursor;
    cursor += gap;
    return { lane, i, start, end, mid:(start + end) / 2, cells };
  });
}

// Same-team pairs are undirected. A cross-team record is always from our hero's perspective.
export function pairs(allies: Member[], enemies: Member[], data: RelationData) {
  const links: Link[] = [];
  function add(a: Member, b: Member, record: PairRate | undefined) {
    if (!record || record[1] <= 0) return;
    const [rate, count] = record;
    const kind = a.team === b.team ? a.team : 'versus';
    const strength = Math.abs(rate - .5);
    links.push({ a,b,kind,rate,count,strength,key: a.id + '-' + b.id });
  }
  for (const team of [allies, enemies]) team.forEach((a,i) => {
    for (const b of team.slice(i+1)) add(a,b,data.synergy[a.id]?.[b.id] ?? data.synergy[b.id]?.[a.id]);
  });
  for (const a of allies) for (const b of enemies) add(a,b,data.opponents[a.id]?.[b.id]);
  return links;
}

export function strongPairs(links: Link[]) {
  const score = (d: Link) => d.strength * d.count / (d.count + 300);
  const chosen = new Set<string>();
  for (const kind of ['ally','enemy','versus']) {
    const list = links.filter(d => d.kind === kind).sort((a,b) => score(b) - score(a));
    for (const d of list.slice(0,kind === 'versus' ? 6 : 3)) chosen.add(d.key);
  }
  return chosen;
}

// Allocate a separate attachment point to each possible connection along the inner arc.
export function ribbon(link: Link) {
  const {a,b,kind} = link;
  const other = (p:Member, q:Member) => {
    const pos = kind === 'versus' ? (q.slot - 2) * .021 : (q.slot < p.slot ? -.082 : .082);
    return p.angle + (p.team === 'ally' ? -pos : pos);
  };
  const ra = other(a,b), rb = other(b,a);
  const width = (2.5 + Math.min(.15,link.strength) * 105) / 2;
  const r = 199;
  const f = kind === 'versus' ? .47 : .66 - .055 * Math.abs(a.slot-b.slot);
  const p = path();
  const pa = polar(ra - width/r,r);
  p.moveTo(pa.x,pa.y);
  const curve = (u:number,v:number) => {
    const end = polar(v-width/r,r);
    const c1 = polar(u+width/r, r*f);
    const c2 = polar(v-width/r, r*f);
    p.bezierCurveTo(c1.x,c1.y,c2.x,c2.y,end.x,end.y);
  };
  p.arc(0,0,r,ra-width/r-Math.PI/2,ra+width/r-Math.PI/2);
  curve(ra,rb);
  p.arc(0,0,r,rb-width/r-Math.PI/2,rb+width/r-Math.PI/2);
  curve(rb,ra);
  p.closePath();
  return p.toString();
}
