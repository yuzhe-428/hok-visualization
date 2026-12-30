import { contours } from 'd3';
import { measures, type CombatRow } from './lineup-combat.ts';
import { lanes } from './model.ts';

export type TerrainView = 'perspective' | 'profile';
export type TerrainPose = { yaw: number; tilt: number };
export type TerrainPoint = { x: number; y: number; depth: number };
type Values = readonly (readonly (number | null)[])[];
export const terrainWorld = { width: 1.64, depth: 1.28, height: .99 };
export const terrainPresets = [
  { yaw: .69, tilt: .50 }, { yaw: 2.45, tilt: .50 },
  { yaw: 3.83, tilt: .50 }, { yaw: 5.59, tilt: .50 },
] as const;
export const initialTerrainPose: TerrainPose = terrainPresets[0];
export const lastMetric = measures.length - 1;
export const lastHero = lanes.length - 1;
export const fullTerrainTurn = 2 * Math.PI;

export function turnTerrain(pose: TerrainPose, yawDelta: number, tiltDelta: number): TerrainPose {
  const yaw = (pose.yaw + yawDelta) % fullTerrainTurn;
  return {
    yaw: yaw < 0 ? yaw + fullTerrainTurn : yaw,
    tilt: Math.max(.24, Math.min(1.03, pose.tilt + tiltDelta)),
  };
}

function tangent(a: number, b: number) {
  return a * b > 0 ? 2 * a * b / (a + b) : 0;
}

function interpolateLine(values: readonly (number | null)[], at: number) {
  const i = Math.floor(at);
  const progress = at - i;
  const a = values[i], b = values[i + 1];
  if (progress < 1e-8) return a ?? null;
  if (a == null || b == null) return null;
  const before = values[i - 1], after = values[i + 2];
  const slope = b - a;
  const da = before == null ? slope : tangent(a - before, slope);
  const db = after == null ? slope : tangent(slope, after - b);
  const tt = progress ** 2, ttt = progress ** 3;
  const value = (2 * ttt - 3 * tt + 1) * a + (ttt - 2 * tt + progress) * da
    + (-2 * ttt + 3 * tt) * b + (ttt - tt) * db;
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), value));
}

export function interpolateTerrain(values: Values, metric: number, slot: number) {
  return interpolateLine(values.map(row => interpolateLine(row, metric)), slot);
}

export type TerrainSample = {
  row: CombatRow;
  metric: number;
  value: number;
  cell: CombatRow['cells'][number];
};

export function buildTerrain(rows: CombatRow[]) {
  const values = lanes.map((_, slot) =>
    measures.map((_, metric) => rows.find(row => row.slot === slot)?.cells[metric].percentile ?? null));
  const samples = rows.flatMap(row => row.cells.flatMap<TerrainSample>((cell, metric) =>
    cell.percentile === null ? [] : [{ row, cell, metric, value: cell.percentile }]));
  // Each lane gets one marker. On a tie keep the first measure in axis order.
  const peaks = rows.flatMap(row => {
    const points = samples.filter(point => point.row === row);
    return points.length ? [points.reduce((best, point) => point.value > best.value ? point : best)] : [];
  });

  const subdivisions = 12;
  const columns = lastMetric * subdivisions + 1;
  const depth = lastHero * subdivisions + 1;
  const heights = Array.from({ length: columns * depth }, (_, i) =>
    interpolateTerrain(values, (i % columns) / subdivisions, Math.floor(i / columns) / subdivisions));
  const bands = contours().size([columns, depth]).thresholds([.25, .5, .75])(
    heights.map(height => height ?? NaN),
  ).map(band => ({
    level: band.value,
    rings: band.coordinates.flatMap(polygon => polygon.map(ring => ring.map(([x, y]) => ({
      metric: Math.max(0, Math.min(lastMetric, (x - .5) / subdivisions)),
      slot: Math.max(0, Math.min(lastHero, (y - .5) / subdivisions)),
    })))),
  }));
  return { values, samples, peaks, columns, depth, subdivisions, heights, bands };
}

export type Terrain = ReturnType<typeof buildTerrain>;

export function terrainCamera(width: number, height: number, pose: TerrainPose, mode: TerrainView) {
  const yaw = mode === 'perspective' ? pose.yaw : 0;
  const tilt = mode === 'profile' ? 0 : pose.tilt;
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinTilt = Math.sin(tilt), cosTilt = Math.cos(tilt);
  const nearMetric = sinYaw >= 0 ? lastMetric : 0;
  const nearSlot = cosYaw >= 0 ? 0 : lastHero;
  const backMetric = lastMetric - nearMetric;
  const zAxisMetric = backMetric;
  const zAxisSlot = nearSlot;
  const raw = (metric: number, slot: number, percentile: number) => {
    const worldX = (metric / lastMetric - .5) * terrainWorld.width;
    const worldY = (slot / lastHero - .5) * terrainWorld.depth;
    const z = percentile * terrainWorld.height;
    const distance = worldY * cosYaw - worldX * sinYaw;
    return {
      x: worldX * cosYaw + worldY * sinYaw,
      y: -distance * sinTilt - z * cosTilt,
      depth: distance * cosTilt - z * sinTilt,
    };
  };
  const corners = [0, lastMetric].flatMap(x => [0, lastHero].flatMap(y => [0, 1].map(z => raw(x, y, z))));
  const lowX = Math.min(...corners.map(point => point.x)), highX = Math.max(...corners.map(point => point.x));
  const lowY = Math.min(...corners.map(point => point.y)), highY = Math.max(...corners.map(point => point.y));
  const small = width < 365;
  const profile = mode === 'profile';
  const left = small ? 46 : 54;
  const right = width - (profile ? 24 : small ? 46 : 54);
  const top = mode === 'perspective' ? 54 : 16;
  const bottom = height - (profile ? 104 : 54);
  // Fit the entire orbit so the terrain keeps its scale while turning.
  const diagonal = Math.hypot(terrainWorld.width, terrainWorld.depth);
  const fitWidth = mode === 'perspective' ? diagonal : highX - lowX;
  const fitHeight = mode === 'perspective' ? Math.hypot(diagonal, terrainWorld.height) : highY - lowY;
  const scale = Math.max(1, Math.min((right - left) / fitWidth, (bottom - top) / fitHeight));
  const originX = (left + right - (lowX + highX) * scale) / 2;
  const originY = (top + bottom - (lowY + highY) * scale) / 2;
  const project = (metric: number, slot: number, value: number): TerrainPoint => {
    const point = raw(metric, slot, value);
    return { x: originX + point.x * scale, y: originY + point.y * scale, depth: point.depth };
  };
  const zAxisSide = project(zAxisMetric, zAxisSlot, 0).x < project(lastMetric / 2, lastHero / 2, 0).x ? -1 : 1;
  return { project, width, height, nearMetric, nearSlot, zAxisMetric, zAxisSlot, zAxisSide,
    metricWallOpacity: Math.min(1, Math.abs(sinYaw) * 5),
    slotWallOpacity: Math.min(1, Math.abs(cosYaw) * 5),
  };
}

export type TerrainCamera = ReturnType<typeof terrainCamera>;
