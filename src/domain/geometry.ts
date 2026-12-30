import { zoneLimit } from './draft.ts';
import type { Zone } from './model.ts';

type Axial = [q: number, r: number];
const directions: Axial[] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export type Point = [x: number, y: number];

export function axialSpiral(count: number, radius: number): Point[] {
  if (!count) return [];
  const cells: Axial[] = [[0, 0]];
  for (let ring = 1; cells.length < count; ring++) {
    let q = -ring;
    let r = ring;
    for (const [dq, dr] of directions) {
      for (let step = 0; step < ring && cells.length < count; step++) {
        cells.push([q, r]);
        q += dq;
        r += dr;
      }
    }
  }
  return cells.map(([q, r]) => [1.5 * radius * q, Math.sqrt(3) * radius * (r + q / 2)]);
}

export function hexagon(radius: number): Point[] {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = index * Math.PI / 3;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
}

export function pointsPath(points: Point[]) {
  return points.map(([x, y], index) => (index === 0 ? 'M' : 'L') + x + ',' + y).join(' ') + 'Z';
}

export const draftWidth = 770;
export const draftHeight = 708;
export const draftCenter: Point = [385, 354];
export const sectorRadius = 180;
export const slotTokenRadius = 15.6;
export const baseRadius = 236;
export const liftDistance = 78;
export const tau = 2 * Math.PI;

export const sectorAngles: Record<Zone, [start: number, end: number]> = {
  ban: [-Math.PI / 3, Math.PI / 3],
  enemy: [Math.PI / 3, Math.PI],
  ally: [Math.PI, 5 * Math.PI / 3],
};

export function polar(radius: number, angle: number): Point {
  return [draftCenter[0] + radius * Math.sin(angle), draftCenter[1] - radius * Math.cos(angle)];
}

export function slotPositions(zone: Zone, banLimit: number, ordered = false, red = false) {
  if (zone === 'ban' && ordered) {
    // Mirror only the ban positions, so the allied team stays on the left.
    const direction = red ? -1 : 1;
    return [-.57, .57, -.19, .19].map(angle => polar(108, direction * angle))
      .concat([.15, -.15, .44, -.44, .73, -.73].map(angle => polar(147, direction * angle)));
  }
  const count = zoneLimit(zone, banLimit);
  const [start, end] = sectorAngles[zone];
  const mid = (start + end) / 2;
  const rows = count > 6
    ? [{ size: Math.ceil(count / 2), radius: 147 }, { size: Math.floor(count / 2), radius: 108 }]
    : [{ size: count, radius: 130 }];
  const positions = rows.flatMap(({ size, radius }) => Array.from({ length: size }, (_, index) => {
    const offset = size > 1 ? (index / (size - 1) - 0.5) * 1.42 : 0;
    return polar(radius, mid + offset);
  }));
  return zone === 'ally' ? positions.reverse() : positions;
}

export function dropTarget(x: number, y: number): Zone | 'return' | null {
  const dx = x - draftCenter[0];
  const dy = y - draftCenter[1];
  const radius = Math.hypot(dx, dy);
  if (radius >= baseRadius - 14 && radius <= baseRadius + liftDistance + 18) return 'return';
  if (radius < 22 || radius > sectorRadius + 3) return null;
  const angle = (Math.atan2(dx, -dy) + tau) % tau;
  if (angle < sectorAngles.ban[1] || angle >= sectorAngles.ally[1]) return 'ban';
  return angle < sectorAngles.enemy[1] ? 'enemy' : 'ally';
}
