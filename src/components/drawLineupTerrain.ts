import { rgb, scaleLinear } from 'd3';
import {
  terrainWorld, type Terrain, type TerrainCamera, type TerrainPoint, type TerrainSample, type TerrainView,
} from '../domain/lineup-terrain.ts';

const heightColor = scaleLinear<string>()
  .domain([0, .23, .45, .64, .83, 1])
  .range(['#1d3c63', '#326f9c', '#5598ad', '#93b5a4', '#d5b783', '#ffcc82']);
const palette = Array.from({ length: 256 }, (_, i) => rgb(heightColor(i / 255)));
type Vertex = TerrainPoint & { r: number; g: number; b: number; alpha: number };
const sampleKey = (point: TerrainSample) => point.row.slot + '-' + point.metric;

// The preset picker and the displayed surface must use identical pixel centres and depth tolerances.
function rasterize(terrain: Terrain, camera: TerrainCamera, ctx?: CanvasRenderingContext2D, focusSlot: number | null = null) {
  const density = Math.min(globalThis.devicePixelRatio || 1, 1.6, 920 / camera.width);
  const width = Math.max(1, Math.round(camera.width * density));
  const height = Math.max(1, Math.round(camera.height * density));
  const sx = width / camera.width, sy = height / camera.height;
  const image = ctx?.createImageData(width, height);
  const depths = new Float32Array(width * height).fill(Infinity);
  const { columns, depth, heights, subdivisions } = terrain;
  const vertices = heights.map<Vertex | null>((value, i) => {
    if (value === null) return null;
    const column = i % columns, row = Math.floor(i / columns);
    const point = camera.project(column / subdivisions, row / subdivisions, value);
    const x = point.x * sx, y = point.y * sy;
    if (!image) return { x, y, depth: point.depth, r: 0, g: 0, b: 0, alpha: 0 };
    const previousX = heights[column > 0 ? i - 1 : i] ?? value;
    const nextX = heights[column < columns - 1 ? i + 1 : i] ?? value;
    const previousY = heights[row > 0 ? i - columns : i] ?? value;
    const nextY = heights[row < depth - 1 ? i + columns : i] ?? value;
    const dx = (nextX - previousX) * (columns - 1) * terrainWorld.height / (2 * terrainWorld.width);
    const dy = (nextY - previousY) * (depth - 1) * terrainWorld.height / (2 * terrainWorld.depth);
    const sun = Math.max(0, (.62 * dx - .31 * dy + .72) / Math.hypot(dx, dy, 1));
    const light = .77 + sun * .35;
    const color = palette[Math.round(value * 255)];
    const fade = focusSlot === null ? 0 : Math.min(1, 2 * Math.abs(row / subdivisions - focusSlot));
    return { x, y, depth: point.depth, alpha: 188 - 43 * fade,
      r: color.r * light, g: color.g * light, b: color.b * light };
  });

  function triangle(a: Vertex | null, b: Vertex | null, c: Vertex | null) {
    if (!a || !b || !c) return;
    const area = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(area) < 1e-6) return;
    const left = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const right = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const px = x + .5 - c.x, py = y + .5 - c.y;
        const u = ((b.y - c.y) * px + (c.x - b.x) * py) / area;
        const v = ((c.y - a.y) * px + (a.x - c.x) * py) / area;
        const w = 1 - u - v;
        if (u < -.0001 || v < -.0001 || w < -.0001) continue;
        const index = y * width + x;
        const d = a.depth * u + b.depth * v + c.depth * w;
        if (d >= depths[index]) continue;
        depths[index] = d;
        if (!image) continue;
        const at = index * 4;
        image.data[at] = a.r * u + b.r * v + c.r * w;
        image.data[at + 1] = a.g * u + b.g * v + c.g * w;
        image.data[at + 2] = a.b * u + b.b * v + c.b * w;
        image.data[at + 3] = a.alpha * u + b.alpha * v + c.alpha * w;
      }
    }
  }

  for (let row = 0; row < depth - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const i = row * columns + column;
      const a = vertices[i], b = vertices[i + 1], c = vertices[i + columns], d = vertices[i + columns + 1];
      triangle(a, b, c);
      triangle(b, c, d);
    }
  }

  function visible(point: TerrainPoint, bias = .015) {
    const x = Math.floor(point.x * sx), y = Math.floor(point.y * sy);
    return x >= 0 && x < width && y >= 0 && y < height && point.depth <= depths[y * width + x] + bias;
  }
  const visibility = new Map<string, boolean>();
  for (const sample of terrain.samples) {
    visibility.set(sampleKey(sample), visible(camera.project(sample.metric, sample.row.slot, sample.value), .018));
  }
  return { width, height, sx, sy, image, depths, visible, visibility };
}

export function terrainVisibility(terrain: Terrain, camera: TerrainCamera): Map<string, boolean> {
  return rasterize(terrain, camera).visibility;
}

function between(a: TerrainPoint, b: TerrainPoint, t: number): TerrainPoint {
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), depth: a.depth + t * (b.depth - a.depth) };
}

// A vertical in world space has constant screen x. Fill its visible pixels only, from ridge to floor.
function paintCurtain(buffer: ReturnType<typeof rasterize>, ridge: (TerrainPoint | null)[],
  floor: TerrainPoint[], color: string) {
  const { sx, sy, width, height, depths, image } = buffer;
  if (!image) return;
  const ink = rgb(color), pixels = image.data;
  for (let i = 1; i < ridge.length; i++) {
    const a = ridge[i - 1], b = ridge[i];
    if (!a || !b || Math.abs(b.x - a.x) < 1e-6) continue;
    const start = Math.max(0, Math.ceil(Math.min(a.x, b.x) * sx - .5));
    const end = Math.min(width, Math.ceil(Math.max(a.x, b.x) * sx - .5));
    for (let x = start; x < end; x++) {
      const t = ((x + .5) / sx - a.x) / (b.x - a.x);
      const top = between(a, b, t), bottom = between(floor[i - 1], floor[i], t);
      const y0 = Math.max(0, Math.ceil(top.y * sy - .5)), y1 = Math.min(height, Math.ceil(bottom.y * sy - .5));
      for (let y = y0; y < y1; y++) {
        const f = ((y + .5) / sy - top.y) / (bottom.y - top.y);
        const index = y * width + x;
        if (top.depth + (bottom.depth - top.depth) * f > depths[index] + .015) continue;
        const at = index * 4, alpha = .24 - .20 * f;
        const old = pixels[at + 3] / 255 * (1 - alpha);
        const total = alpha + old;
        pixels[at] = (ink.r * alpha + pixels[at] * old) / total;
        pixels[at + 1] = (ink.g * alpha + pixels[at + 1] * old) / total;
        pixels[at + 2] = (ink.b * alpha + pixels[at + 2] * old) / total;
        pixels[at + 3] = total * 255;
      }
    }
  }
}

export function drawLineupTerrain(canvas: HTMLCanvasElement, terrain: Terrain, camera: TerrainCamera,
  focusSlot: number | null = null, activeKey: string | null = null, mode: TerrainView = 'perspective'): Map<string, boolean> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return terrainVisibility(terrain, camera);
  const buffer = rasterize(terrain, camera, ctx, focusSlot);
  const { width, height, sx, sy, image, visible, visibility } = buffer;
  if (!image) return visibility;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const { project } = camera;
  const { columns, subdivisions, heights } = terrain;
  const rows = new Map(terrain.samples.map(({ row }) => [row.slot, row]));
  const ridges = Array.from(rows.values(), row => {
    const points = Array.from({ length: columns }, (_, i) => {
      const value = heights[row.slot * subdivisions * columns + i];
      return value === null ? null : project(i / subdivisions, row.slot, value);
    });
    if (row.slot === focusSlot && mode === 'perspective') {
      const floor = points.map((_, i) => project(i / subdivisions, row.slot, 0));
      paintCurtain(buffer, points, floor, row.color);
    }
    return { row, points };
  });

  ctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.setTransform(sx, 0, 0, sy, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Test inside each segment as well as its endpoints so it cannot bridge a nearer ridge.
  function trace(path: Path2D, points: (TerrainPoint | null)[], front = true) {
    let prev: TerrainPoint | null = null, pen = false;
    for (const point of points) {
      if (!point) { prev = null; pen = false; continue; }
      const steps = prev ? Math.max(1, Math.ceil(Math.max(Math.abs(point.x - prev.x) * sx, Math.abs(point.y - prev.y) * sy))) : 1;
      for (let i = 1; i <= steps; i++) {
        const p = prev && i < steps ? between(prev, point, i / steps) : point;
        if (visible(p) !== front) { pen = false; continue; }
        if (pen) path.lineTo(p.x, p.y);
        else path.moveTo(p.x, p.y);
        pen = true;
      }
      prev = point;
    }
  }

  for (const { level, rings } of terrain.bands) {
    const path = new Path2D();
    for (const ring of rings) trace(path, ring.map(p => project(p.metric, p.slot, level)));
    ctx.strokeStyle = level >= .75 ? '#fff0c5' : '#c6e9f4';
    ctx.globalAlpha = .38;
    ctx.lineWidth = .7;
    ctx.stroke(path);
  }

  if (mode === 'perspective') {
    for (const sample of terrain.samples) {
      const { row, metric, value } = sample;
      const key = sampleKey(sample), active = key === activeKey;
      const stem = active || (activeKey === null && focusSlot === row.slot && visibility.get(key));
      const pin = activeKey === null && focusSlot === null && terrain.peaks.includes(sample) && visibility.get(key);
      if (!stem && !pin) continue;
      const top = project(metric, row.slot, value);
      const ends = pin ? [{ ...top, y: top.y - 8 }, top] : [top, project(metric, row.slot, 0)];
      ctx.strokeStyle = row.color;
      ctx.lineWidth = active ? 1.65 : 1.05;
      const front = new Path2D();
      trace(front, ends);
      ctx.globalAlpha = .78;
      ctx.stroke(front);
      if (stem) {
        const behind = new Path2D();
        trace(behind, ends, false);
        ctx.globalAlpha = .16;
        ctx.setLineDash([2, 4]);
        ctx.stroke(behind);
        ctx.setLineDash([]);
      }
    }
  }

  for (const { row, points } of ridges) {
    const selected = focusSlot === row.slot, dim = focusSlot !== null && !selected;
    const thickness = selected ? 3.2 : dim ? 1.1 : 2.1;
    const path = new Path2D();
    trace(path, points);
    ctx.globalAlpha = selected ? 1 : dim ? .24 : .92;
    if (!dim) {
      ctx.strokeStyle = '#0c1826cc';
      ctx.lineWidth = thickness + 1.6;
      ctx.stroke(path);
    }
    ctx.strokeStyle = row.color;
    ctx.lineWidth = thickness;
    ctx.stroke(path);
  }

  for (const sample of terrain.samples) {
    const { row, metric, value } = sample;
    const key = sampleKey(sample), active = key === activeKey, selected = row.slot === focusSlot;
    const p = project(metric, row.slot, value);
    if (!visibility.get(key)) {
      if (selected) {
        ctx.globalAlpha = .25;
        ctx.strokeStyle = row.color;
        ctx.lineWidth = 1;
        ctx.setLineDash([2.5, 2]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      continue;
    }
    if (active) {
      ctx.globalAlpha = .95;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = row.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = selected || active || focusSlot === null ? 1 : .24;
    ctx.beginPath();
    ctx.arc(p.x, p.y, active || selected ? 4.2 : 2.6, 0, Math.PI * 2);
    ctx.fillStyle = row.color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = active ? 1.5 : .8;
    ctx.stroke();
  }
  ctx.restore();
  return visibility;
}
