export type Point = readonly [number, number];
export type CrystalPlacement = { point: Point; scale: number };
export type CrystalLayout = 'shared' | 'apart';
type Vector = readonly [number, number, number];
export type Quaternion = readonly [number, number, number, number];
type Triangle = readonly [number, number, number];

export const spaceWidth = 600;
export const spaceHeight = 426;
export const spaceCenter: Point = [spaceWidth / 2, 208];
export const crystalRadius = 60;
export const crystalSlots = 5;
export const crystalOrbit = { x: 192, y: 138 } as const;
export const sharedCrystalScale = 2.82;

// Order matches the six metrics in lineup-combat.
const axes: readonly Vector[] = [
  [1, 0, 0], [0, 0, 1], [0, 1, 0],
  [-1, 0, 0], [0, 0, -1], [0, -1, 0],
];
const equator = [0, 1, 3, 4];
const triangles = equator.flatMap<Triangle>((a, i) => {
  const b = equator[(i + 1) % equator.length];
  return [[2, b, a], [5, a, b]];
});

const ringAngles = Array.from({ length: crystalSlots }, (_, i) => -Math.PI / 2 + i * Math.PI * 2 / crystalSlots);
const focusCorners: readonly Point[] = [[105, 64], [495, 64], [495, 331], [105, 331]];

export function layoutCrystals(focus: number | null, layout: CrystalLayout = 'apart'): CrystalPlacement[] {
  if (layout === 'shared') return ringAngles.map(() => ({ point: spaceCenter, scale: sharedCrystalScale }));

  const { x, y } = crystalOrbit;
  const ring = ringAngles.map<Point>(angle => [
    spaceCenter[0] + x * Math.cos(angle),
    spaceCenter[1] + y * Math.sin(angle),
  ]);
  if (focus === null) return ring.map(point => ({ point, scale: 1 }));

  const remaining = ring.filter((_, index) => index !== focus);
  // Preserve cyclic order and minimize travel when the four positions reflow.
  const arrangements = focusCorners.map((_, offset) =>
    remaining.map((_, i) => focusCorners[(i + offset) % remaining.length]));
  const cost = (positions: Point[]) => positions.reduce((sum, [px, py], i) =>
    sum + (px - remaining[i][0]) ** 2 + (py - remaining[i][1]) ** 2, 0);
  const nearest = arrangements.reduce((a, b) => cost(a) <= cost(b) ? a : b);
  return ring.map((_, index) => index === focus
    ? { point: spaceCenter, scale: 2.04 }
    : { point: nearest[index < focus ? index : index - 1], scale: .82 });
}

function axisAngle(axis: Vector, angle: number): Quaternion {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

function multiply([ax, ay, az, aw]: Quaternion, [bx, by, bz, bw]: Quaternion): Quaternion {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function normalize([x, y, z, w]: Quaternion): Quaternion {
  const length = Math.hypot(x, y, z, w);
  return [x / length, y / length, z / length, w / length];
}

export const initialCrystalRotation = multiply(axisAngle(axes[0], .42), axisAngle(axes[2], -.59));

// 从正八面体的面心看向中心，六条半轴的投影长度一致，彼此相隔 60°。
export const compareRotation = multiply(axisAngle(axes[1], Math.PI / 6),
  multiply(axisAngle(axes[0], Math.asin(1 / Math.sqrt(3))), axisAngle(axes[2], -Math.PI / 4)));

// 选中的半轴靠近画面平面，略向观察者倾斜。绕轴转动的余量用来分开另两根轴。
export function metricViewRotation(from: Quaternion, axis: number): Quaternion {
  const x = axes[0], y = axes[2], z = axes[1];
  const upright = [
    axisAngle(z, Math.PI / 2), axisAngle(x, -Math.PI / 2), axisAngle(x, 0),
    axisAngle(z, -Math.PI / 2), axisAngle(x, Math.PI / 2), axisAngle(x, Math.PI),
  ][axis];
  const rad = Math.PI / 180;
  let best = from;
  let cost = Infinity;
  // 避开左右标签的引线和正对视线的角度，优先就近转动。
  for (const bearing of [32, 56, 72, 108, 124, 148, 212, 236, 252, 288, 304, 328]) {
    const front = multiply(axisAngle(z, bearing * rad), axisAngle(x, 13 * rad));
    for (let turn = 0; turn < 360; turn += 90) {
      for (const twist of [37, 53]) {
        const pose = normalize(multiply(front, multiply(axisAngle(y, (turn + twist) * rad), upright)));
        const dot = Math.abs(pose.reduce((d, q, i) => d + q * from[i], 0));
        const tips = axes.map(v => rotate(v, pose));
        let penalty = 0;
        for (let i = 0; i < tips.length; i++) {
          const [u, v] = tips[i];
          const tx = Math.abs(u * sharedCrystalScale * crystalRadius);
          const ty = Math.abs(v * sharedCrystalScale * crystalRadius);
          const gap = Math.hypot(Math.max(0, 155 - tx), Math.min(ty, Math.abs(ty - 96)));
          penalty += Math.max(0, 23 - gap) * (i === axis ? .035 : .012);
        }
        const score = 1 - dot + penalty;
        if (score < cost) { cost = score; best = pose; }
      }
    }
  }
  return best;
}

export function turnCrystal(rotation: Quaternion, dx: number, dy: number): Quaternion {
  const yaw = axisAngle(axes[2], dx * .011);
  const pitch = axisAngle(axes[0], dy * .011);
  return normalize(multiply(yaw, multiply(pitch, rotation)));
}

export function blendRotation(from: Quaternion, to: Quaternion, t: number): Quaternion {
  const sameHemisphere = from.reduce((dot, value, i) => dot + value * to[i], 0) >= 0;
  const target = sameHemisphere ? to : to.map(value => -value);
  return normalize([
    from[0] * (1 - t) + target[0] * t,
    from[1] * (1 - t) + target[1] * t,
    from[2] * (1 - t) + target[2] * t,
    from[3] * (1 - t) + target[3] * t,
  ]);
}

function rotate([x, y, z]: Vector, q: Quaternion): Vector {
  const [rx, ry, rz] = multiply(multiply(q, [x, y, z, 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [rx, ry, rz];
}

function normal([a, b, c]: readonly [Vector, Vector, Vector]): Vector | null {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const length = Math.hypot(x, y, z);
  return length > 1e-8 ? [x / length, y / length, z / length] : null;
}

export function projectCrystal(values: readonly (number | null)[], rotation: Quaternion) {
  const axisTips = axes.map(([x, y, z]) => rotate([x * crystalRadius, y * crystalRadius, z * crystalRadius], rotation));
  const vertices = axisTips.map<Vector | null>(([x, y, z], i) => {
    const value = values[i];
    if (value == null) return null;
    return [x * value, y * value, z * value];
  });
  const faces = triangles.flatMap((indices, id) => {
    const [a, b, c] = indices.map(index => vertices[index]);
    if (!a || !b || !c) return [];
    const corners = [a, b, c] as const;
    const direction = normal(corners);
    if (!direction) return [];
    const depth = (a[2] + b[2] + c[2]) / 3;
    const points = corners.map(([x, y]) => x.toFixed(3) + ',' + (-y).toFixed(3)).join(' ');
    return [{ id, axes: indices, normal: direction, depth, points }];
  }).sort((a, b) => a.depth - b.depth);
  return { axisTips, vertices, faces };
}

export type CrystalProjection = ReturnType<typeof projectCrystal>;

export function layoutCrystalCallouts(
  mesh: CrystalProjection, { point: [cx, cy], scale }: CrystalPlacement,
  layout: CrystalLayout | 'solo', showPercentiles: boolean,
) {
  const project = ([x, y]: Vector): Point => [cx + x * scale, cy - y * scale];
  const anchors = mesh.axisTips.map((tip, axis) => {
    const value = showPercentiles ? mesh.vertices[axis] : tip;
    return { axis, vertex: value && project(value), reference: project(value ?? tip) };
  }).sort((a, b) => a.reference[0] - b.reference[0]);
  const x = layout === 'solo' ? 135 : layout === 'shared' ? 145 : 166;
  const rows = layout === 'solo' ? [166,270,374] : layout === 'shared' ? [112, 209, 304] : [168, 219, 270];
  return (['left', 'right'] as const).flatMap((side, column) =>
    anchors.slice(column * 3, column * 3 + 3)
      .sort((a, b) => a.reference[1] - b.reference[1])
      .map(({ axis, vertex }, row) => ({
        axis, vertex, side, point: [side === 'left' ? x : spaceWidth - x, rows[row]] as Point,
      })));
}

export function interpolateCrystalValues(from: readonly (number | null)[], to: readonly (number | null)[], t: number) {
  return to.map((value, i) => {
    const previous = from[i];
    return value === null || previous == null || previous === value ? value : previous * (1 - t) + value * t;
  });
}
