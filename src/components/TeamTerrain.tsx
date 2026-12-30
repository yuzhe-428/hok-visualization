import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { curveMonotoneX, line } from 'd3';
import { heroPortrait } from '../data.ts';
import { shortHeroName } from '../domain/analytics.ts';
import { measures, type CombatRow } from '../domain/lineup-combat.ts';
import {
  buildTerrain, fullTerrainTurn, initialTerrainPose, lastHero, lastMetric, terrainCamera, terrainPresets, turnTerrain,
  type Terrain, type TerrainCamera, type TerrainPoint, type TerrainPose, type TerrainSample, type TerrainView,
} from '../domain/lineup-terrain.ts';
import { Icon, Segments } from './ui.tsx';
import { drawLineupTerrain, terrainVisibility } from './drawLineupTerrain.ts';
import '../styles/team-terrain.css';

const levels = [0, .25, .5, .75, 1];
const whole = Array.from({ length: measures.length }, (_, i) => i);
const slots = Array.from({ length: lastHero + 1 }, (_, i) => i);
const metricShortNames = ['伤害', '参团', '控制', '转伤', '推塔', '控龙'];
const keyboardTurns = new Map<string, [number, number]>([
  ['ArrowLeft', [Math.PI / 12, 0]], ['ArrowRight', [-Math.PI / 12, 0]],
  ['ArrowUp', [0, .08]], ['ArrowDown', [0, -.08]],
]);
const pct = (value: number) => (value * 100).toFixed(1) + '%';
const sampleKey = ({ row, metric }: TerrainSample) => row.slot + '-' + metric;
const shortName = (row: CombatRow) => shortHeroName(row.hero.name)[0].replace('元流之子', '元流');
const move = (x: number, y: number) => `translate(${x} ${y})`;
type ScreenPoint = Pick<TerrainPoint, 'x' | 'y'>;
const pointsPath = (points: ScreenPoint[], close = false) =>
  points.map(({ x, y }, i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join(' ') + (close ? ' Z' : '');
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function outwardNormal(edge: ScreenPoint[], center: ScreenPoint) {
  const start = edge[0], end = edge[edge.length - 1];
  const dx = end.x - start.x, dy = end.y - start.y;
  const side = (start.y - center.y) * dx - (start.x - center.x) * dy < 0 ? -1 : 1;
  const scale = side / Math.hypot(dx, dy);
  return { x: -dy * scale, y: dx * scale };
}

function fitAxisLabels(edge: ScreenPoint[], offset: ScreenPoint, gap: ScreenPoint, min: ScreenPoint, max: ScreenPoint) {
  const start = edge[0], end = edge[edge.length - 1];
  const axis = Math.abs(end.x - start.x) / gap.x >= Math.abs(end.y - start.y) / gap.y ? 'x' : 'y';
  const direction = end[axis] > start[axis] ? 1 : -1;
  const span = Math.min(max[axis] - min[axis], Math.max(Math.abs(end[axis] - start[axis]), gap[axis] * (edge.length - 1)));
  const center = clamp((start[axis] + end[axis]) / 2 + offset[axis],
    min[axis] + span / 2, max[axis] - span / 2);
  return edge.map((anchor, i) => ({
    anchor,
    label: {
      x: clamp(anchor.x + offset.x, min.x, max.x),
      y: clamp(anchor.y + offset.y, min.y, max.y),
      [axis]: center + direction * span * (i / (edge.length - 1) - .5),
    },
  }));
}

const pointAt = (camera: TerrainCamera, sample: TerrainSample) =>
  camera.project(sample.metric, sample.row.slot, sample.value);
const ink = (row: CombatRow) => ({ '--terrain-hero-ink': row.color } as CSSProperties);

function layoutOrbitAxes(camera: TerrainCamera, radius: number, maxNameWidth: number) {
  const { project, nearSlot, nearMetric, width, height } = camera;
  const center = project(lastMetric / 2, lastHero / 2, 0);
  const metricEdge = whole.map(metric => project(metric, nearSlot, 0));
  const heroEdge = slots.map(slot => project(nearMetric, slot, 0));
  const mn = outwardNormal(metricEdge, center);
  const hn = outwardNormal(heroEdge, center);
  const side = -camera.zAxisSide;
  const rail = Math.abs(hn.x) < .43;
  const compact = Math.abs(metricEdge[1].x - metricEdge[0].x) < 48
    && Math.abs(metricEdge[1].y - metricEdge[0].y) < 16;
  const len = compact ? 15 : 25;
  const metricLabels = fitAxisLabels(metricEdge, { x: mn.x * (len + 5), y: 22 * mn.y },
    { x: 2 * len + 1, y: 16 }, { x: len, y: 10 }, { x: width - len, y: height - 11 });
  const nameSpace = rail ? maxNameWidth / 2 + 1 : radius + maxNameWidth + 6;
  const min = rail ? nameSpace : radius + 3;
  const heroLabels = fitAxisLabels(heroEdge,
    { x: side * (rail ? 2 : 10) + hn.x * 16, y: (rail ? 23 : 15) * hn.y },
    { x: rail ? maxNameWidth + 4 : 2 * radius + maxNameWidth + 6, y: rail ? 44 : 2 * radius + 6 },
    { x: side > 0 ? min : nameSpace, y: radius + 4 },
    { x: width - (side > 0 ? nameSpace : min), y: height - (rail ? 29 : radius + 4) });

  // Keep the labels at both ends clear of the 0% tick and the adjacent portrait.
  const tick = project(camera.zAxisMetric, camera.zAxisSlot, 0);
  const boxes = heroLabels.map(({label}) => ({
    x: label.x + (rail ? 0 : side * (nameSpace - min) / 2), y: label.y + (rail ? 9 : 0),
    w: (nameSpace + min) / 2, h: rail ? 22 : 13,
  }));
  boxes.push({x:tick.x + camera.zAxisSide * 15, y:tick.y, w:18, h:9});
  if (nearMetric === 0) metricLabels.reverse();
  for (const {label} of metricLabels) {
    let best = Infinity, bestX = label.x, bestY = label.y;
    for (const dy of [0, 5, 10, 16, 21, 28, 35, 46]) {
      for (const dx of [0, -6, 6, -12, 12, -21, 21, -31, 31, -44, 44]) {
        const cost = dy + 1.15 * Math.abs(dx);
        if (cost >= best) continue;
        const x = clamp(label.x + dx, len, width - len);
        const y = clamp(label.y + dy, 10, height - 11);
        if (boxes.some(box => Math.abs(box.x - x) < box.w + len && Math.abs(box.y - y) < box.h + 9)) continue;
        best = cost; bestX = x; bestY = y;
      }
    }
    label.x = bestX;
    label.y = bestY;
    boxes.push({ ...label, w:len, h:8 });
  }
  if (nearMetric === 0) metricLabels.reverse();
  return { metricLabels, heroLabels, heroSide: side, rail, compact };
}

function ProfileLines({ terrain, rows, x, y, className, current }: {
  terrain: Terrain; rows: CombatRow[]; x: (metric: number) => number; y: (value: number) => number;
  className: string; current?: number | null;
}) {
  const curve = line<number | null>().defined(value => value !== null)
    .x((_, i) => x(i)).y(value => y(value!)).curve(curveMonotoneX);
  return <g fill="none">
    {rows.map(row => <path key={row.slot} className={className} d={curve(terrain.values[row.slot]) ?? ''}
      data-active={row.slot === current} data-muted={current != null && row.slot !== current}
      stroke={row.color}/>)}
  </g>;
}

function TerrainAside({ terrain, active, view, inspect, locate, clear, highlighted }: {
  terrain: Terrain; active?: CombatRow; view: TerrainView; highlighted: string | null;
  inspect: (sample: TerrainSample | null) => void; locate: (sample: TerrainSample) => void; clear: () => void;
}) {
  return <aside className="terrain-aside" aria-label="能力地形读数">
    <div className="terrain-scale" aria-label="高度色阶 0 到 100 百分位">
      <i aria-hidden="true"/>
      <div><span>0% 低谷</span><span>50%</span><span>100% 高峰</span></div>
      <span className="terrain-key">彩色脊线 = 英雄指标</span>
    </div>
    {active ? <div className="terrain-details" style={ink(active)} aria-label={active.hero.name + ' 六项指标'}>
      <div className="terrain-focus-head">
        <img src={heroPortrait(active.hero.id)} alt=""/>
        <span><strong>{shortName(active)}</strong><small>{active.lane}</small></span>
        <button type="button" onClick={clear}>返回全队</button>
      </div>
      <div className="terrain-detail-labels"><span>指标</span><span>百分位</span><span>数值</span></div>
      {active.cells.map((cell, metric) => {
        const sample = terrain.samples.find(s => s.metric === metric && s.row === active) ?? null;
        return <button key={cell.key} type="button" disabled={!sample} className="terrain-detail-row"
          data-metric={cell.key} data-active={!!sample && highlighted === sampleKey(sample)}
          onPointerEnter={() => inspect(sample)} onPointerLeave={() => inspect(null)}
          onFocus={() => inspect(sample)} onBlur={() => inspect(null)} onClick={() => sample && locate(sample)}>
          <span>{cell.label}</span>
          <b>{sample ? pct(sample.value) : '缺数据'}</b>
          <small>{cell.display}</small>
          <i><span style={{width: (sample?.value ?? 0) * 100 + '%'}}/></i>
        </button>;
      })}
    </div> : <div className="terrain-summary">
      <section className="terrain-insight terrain-peaks">
        <h5>个人最高项</h5>
        {terrain.peaks.map(sample => <button type="button" key={sampleKey(sample)} style={ink(sample.row)}
          data-key={sampleKey(sample)} onClick={() => locate(sample)}
          onPointerEnter={() => inspect(sample)} onPointerLeave={() => inspect(null)}>
          <img src={heroPortrait(sample.row.hero.id)} alt=""/>
          <span><strong>{shortName(sample.row)}</strong><small>{sample.cell.label}</small></span>
          <b>{pct(sample.value)}</b>
        </button>)}
      </section>
      <p>{view === 'perspective' ? '拖拽旋转 · ' : ''}点击英雄定位</p>
    </div>}
  </aside>;
}

function TerrainGrid({ camera, view }: { camera: TerrainCamera; view: TerrainView }) {
  const { project: p } = camera;
  const floor = [p(0, 0, 0), p(lastMetric, 0, 0), p(lastMetric, lastHero, 0), p(0, lastHero, 0)];
  if (view === 'profile') {
    return <g className="terrain-grid">
      {levels.map(level => <path key={level} d={pointsPath([p(0, 0, level), p(lastMetric, 0, level)])}/>)}
      {whole.map(metric => <path key={metric} d={pointsPath([p(metric, 0, 0), p(metric, 0, 1)])}/>)}
      <path className="terrain-edge" d={pointsPath([p(0, 0, 1), p(0, 0, 0), p(lastMetric, 0, 0)])}/>
    </g>;
  }
  const backMetric = lastMetric - camera.nearMetric;
  const backSlot = lastHero - camera.nearSlot;
  return <g aria-hidden="true">
    <path className="terrain-floor" d={pointsPath(floor, true)}/>
    <g className="terrain-grid">
      {view === 'perspective' && <>
        <g opacity={camera.metricWallOpacity}>
          {levels.map(level => <path key={level} d={pointsPath([p(backMetric, 0, level), p(backMetric, lastHero, level)])}/>)}
          {slots.map(slot => <path key={slot} d={pointsPath([p(backMetric, slot, 0), p(backMetric, slot, 1)])}/>)}
          <path className="terrain-edge" d={pointsPath([p(backMetric, 0, 0), p(backMetric, 0, 1), p(backMetric, lastHero, 1), p(backMetric, lastHero, 0)])}/>
        </g>
        <g opacity={camera.slotWallOpacity}>
          {levels.map(level => <path key={level} d={pointsPath([p(0, backSlot, level), p(lastMetric, backSlot, level)])}/>)}
          {whole.map(metric => <path key={metric} d={pointsPath([p(metric, backSlot, 0), p(metric, backSlot, 1)])}/>)}
          <path className="terrain-edge" d={pointsPath([p(0, backSlot, 0), p(0, backSlot, 1), p(lastMetric, backSlot, 1), p(lastMetric, backSlot, 0)])}/>
        </g>
      </>}
      {whole.map(metric => <path key={'fx' + metric} d={pointsPath([p(metric, 0, 0), p(metric, lastHero, 0)])}/>)}
      {slots.map(slot => <path key={'fy' + slot} d={pointsPath([p(0, slot, 0), p(lastMetric, slot, 0)])}/>)}
      <path className="terrain-edge" d={pointsPath(floor, true)}/>
    </g>
  </g>;
}

function placeBadges(peaks: TerrainSample[], terrain: Terrain, camera: TerrainCamera) {
  const ordered = peaks.map(sample => ({sample, anchor: pointAt(camera,sample)}))
    .sort((a, b) => a.anchor.x - b.anchor.x);
  if (!ordered.length) return [];
  const gap = camera.width < 400 ? 3 : 5;
  const width = Math.min(108, Math.floor((camera.width - gap * (ordered.length + 1)) / ordered.length));
  const compact = width < 91;
  const tiny = width < 66;
  const height = tiny ? 50 : compact ? 40 : 37;
  const top = Math.min(...terrain.samples.map(sample => pointAt(camera, sample).y));
  const y = clamp(top - height - 70, 4, 56);
  const elbow = Math.max(y + height + 3, top - 14);
  let left = gap;
  return ordered.map(({sample,anchor},i) => {
    const x = clamp(anchor.x - width/2, left, camera.width - (ordered.length-i)*(width+gap));
    left = x + width + gap;
    const mid = x + width / 2;
    // The leaders converge above the surface in the same horizontal order as their endpoints.
    const path = pointsPath([{x:mid,y:y+height},{x:mid,y:y+height+3},{x:anchor.x,y:elbow},anchor]);
    return {sample,box:{x,y},width,height,compact,tiny,path};
  });
}

export function TeamTerrain({ rows, focus, linked, onPick, motion }: {
  rows: CombatRow[]; focus: number | null; linked: number | null; onPick: (index: number | null) => void;
  motion: boolean;
}) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<{ id: number; x: number; y: number; pose: TerrainPose } | null>(null);
  const controlTap = useRef<{ id: number; x: number; y: number; activated: boolean } | null>(null);
  const [size, setSize] = useState({ width: 456, height: 416 });
  const [view, setView] = useState<TerrainView>('perspective');
  const [pose, setPose] = useState(initialTerrainPose);
  const [hover, setHover] = useState<TerrainSample | null>(null);
  const terrain = useMemo(() => buildTerrain(rows), [rows]);
  const camera = useMemo(() => terrainCamera(size.width, size.height, pose, view), [size, pose, view]);
  const reading = linked ?? focus;
  const active = rows.find(row => row.slot === reading);
  const [visibility, setVisibility] = useState<Map<string, boolean>>(new Map());
  const [inspectKey, setInspectKey] = useState<string | null>(null);
  const [pinned, setPinned] = useState<TerrainSample | null>(null);
  const animate = useRef<number | null>(null);
  const directPick = useRef<number | null>(null);
  const previousFocus = useRef<number | null>(null);
  const primary = terrain.peaks.find(sample => sample.row.slot === reading);
  const shown = terrain.samples;
  const isVisible = (sample: TerrainSample) => view === 'profile' || visibility.get(sampleKey(sample)) === true;
  const tooltip = hover && terrain.samples.includes(hover) && isVisible(hover) ? hover : null;
  const highlighted = tooltip ? sampleKey(tooltip) : inspectKey ??
    (pinned && pinned.row === active ? sampleKey(pinned) : null);
  const featured = active ? (primary ? [primary] : []) : terrain.peaks;
  const badges = view === 'perspective' ? placeBadges(featured, terrain, camera) : [];
  const project = camera.project;
  const portraitRadius = view === 'profile' ? 18 : 9.5;
  const axes = view === 'perspective'
    ? layoutOrbitAxes(camera, portraitRadius, Math.max(0, ...rows.map(row => 11.5 * shortName(row).length)))
    : null;
  const zSide = axes ? camera.zAxisSide : -1;
  const heightTickAt = (level: number) =>
    project(axes ? camera.zAxisMetric : 0, axes ? camera.zAxisSlot : 0, level);
  const moved = Math.abs(Math.sin((pose.yaw - initialTerrainPose.yaw) / 2)) > .0001
    || Math.abs(pose.tilt - initialTerrainPose.tilt) > .0001;

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (width && height) setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!canvas.current || view === 'profile') return;
    const next = drawLineupTerrain(canvas.current, terrain, camera, reading, highlighted, view);
    setVisibility(old => old.size === next.size && [...next].every(([k, v]) => old.get(k) === v) ? old : next);
  }, [terrain, camera, view, reading, highlighted]);

  function cancelSpin() {
    if (animate.current !== null) cancelAnimationFrame(animate.current);
    animate.current = null;
  }
  useLayoutEffect(() => {
    return cancelSpin;
  }, [terrain, view]);

  function flyTo(target: TerrainPose) {
    cancelSpin();
    if (!motion || document.hidden) { setPose(target); return; }
    const delta = target.yaw - pose.yaw;
    const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / 280, 0, 1);
      const k = t * t * (3 - 2 * t);
      if (t === 1) { setPose(target); animate.current = null; return; }
      setPose(turnTerrain(pose, arc * k, (target.tilt - pose.tilt) * k));
      animate.current = requestAnimationFrame(step);
    };
    animate.current = requestAnimationFrame(step);
  }

  function reveal(sample: TerrainSample) {
    if (view !== 'perspective' || isVisible(sample)) return;
    // Prefer the closest unobstructed quadrant. In a deep enclosed valley, look down more steeply.
    const key = sampleKey(sample);
    for (const tilt of [.50, .78, 1.03]) {
      const options = terrainPresets.map(preset => {
        const target = {yaw: preset.yaw, tilt};
        const camera = terrainCamera(size.width, size.height, target, 'perspective');
        return {target, camera, distance: pointAt(camera, sample).depth};
      }).sort((a,b) => a.distance - b.distance);
      const crest = terrain.peaks.find(s => s.row === sample.row) ?? sample;
      let fallback: (typeof options)[number] | undefined;
      for (const option of options) {
        if (fallback && option.distance - fallback.distance > .018) break;
        const visible = terrainVisibility(terrain, option.camera);
        if (!visible.get(key)) continue;
        fallback ??= option;
        if (visible.get(sampleKey(crest))) { flyTo(option.target); return; }
      }
      if (fallback) { flyTo(fallback.target); return; }
    }
    // A point in a steep basin can be visible only along a grid axis.
    for (const yaw of [0, Math.PI, Math.PI / 2, 3 * Math.PI / 2]) {
      const target = {yaw, tilt: 1.03};
      if (terrainVisibility(terrain, terrainCamera(size.width, size.height, target, view)).get(key)) {
        flyTo(target);
        return;
      }
    }
  }

  useLayoutEffect(() => {
    if (previousFocus.current === focus) return;
    previousFocus.current = focus;
    setHover(null);
    setInspectKey(null);
    if (directPick.current !== focus) {
      setPinned(null);
      if (focus !== null && primary && primary.row.slot === focus) reveal(primary);
    }
    directPick.current = null;
  }, [focus, primary]);

  function locate(sample: TerrainSample) {
    cancelSpin();
    setPinned(sample);
    setHover(null);
    setInspectKey(null);
    if (focus !== sample.row.slot) directPick.current = sample.row.slot;
    onPick(sample.row.slot);
    reveal(sample);
  }

  function clear() {
    cancelSpin();
    directPick.current = null;
    setHover(null);
    setInspectKey(null);
    setPinned(null);
    onPick(null);
  }
  function choose(row: CombatRow) {
    if (row.slot === focus) { clear(); return; }
    const best = terrain.peaks.find(s => s.row === row);
    if (best) locate(best);
    else onPick(row.slot);
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (view !== 'perspective' || !event.isPrimary || event.button !== 0
      || (event.target as Element).closest('[data-terrain-control]')) return;
    if (event.pointerType === 'mouse') event.preventDefault();
    cancelSpin();
    if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pose };
    setHover(null);
  }

  function rotate(event: PointerEvent<SVGSVGElement>) {
    const held = dragging.current;
    if (!held || event.pointerId !== held.id) return;
    setPose(turnTerrain(held.pose,
      -(event.clientX - held.x) * fullTerrainTurn / size.width, (event.clientY - held.y) * .004));
  }

  function rotateWithKeys(event: KeyboardEvent<SVGSVGElement>) {
    if (view !== 'perspective' || event.target !== event.currentTarget) return;
    const step = keyboardTurns.get(event.key);
    if (!step) return;
    event.preventDefault();
    setHover(null);
    cancelSpin();
    setPose(previous => turnTerrain(previous, ...step));
  }

  function selectView(next: TerrainView) {
    cancelSpin();
    setHover(null);
    setInspectKey(null);
    setView(next);
  }

  function activateControl(activate: () => void) {
    return {
      onPointerDown(event: PointerEvent<SVGGElement>) {
        controlTap.current = event.isPrimary && event.pointerType === 'touch'
          ? { id: event.pointerId, x: event.clientX, y: event.clientY, activated: false }
          : null;
      },
      onPointerUp(event: PointerEvent<SVGGElement>) {
        const tap = controlTap.current;
        if (tap?.id !== event.pointerId
          || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) >= 8) return;
        // A swipe can suppress the browser's next synthesized click.
        tap.activated = true;
        activate();
      },
      onPointerCancel() {
        controlTap.current = null;
      },
      onClick(event: MouseEvent<SVGGElement>) {
        const handled = controlTap.current?.activated;
        controlTap.current = null;
        if (!handled || event.detail === 0) activate();
      },
    };
  }

  const tooltipPoint = tooltip && pointAt(camera, tooltip);
  const tooltipEvents = (sample: TerrainSample) => ({
    onPointerEnter: () => { if (!dragging.current && isVisible(sample)) setHover(sample); },
    onPointerLeave: () => setHover(null),
    ...activateControl(() => locate(sample)),
  });
  const endDrag = () => { dragging.current = null; };
  return <section className="panel combat-card team-terrain" aria-labelledby={id + '-terrain-title'}>
    <header className="terrain-heading">
      <div className="terrain-title">
        <h3 id={id + '-terrain-title'}>三维能力地形图</h3>
        <span>同分路百分位 · 5 英雄 × 6 指标</span>
      </div>
      <div className="terrain-controls">
        <Segments<TerrainView> label="地形观察方式" value={view} onChange={selectView}
          options={[{value:'perspective',label:'3D透视'},{value:'profile',label:'侧视'}]}/>
        <button className="terrain-reset" disabled={!axes || !moved} aria-label="重置视角" title="重置视角" type="button"
          onClick={() => {setHover(null); cancelSpin(); setPose(initialTerrainPose);}}>
          <Icon name="reset" size={14}/><span>重置视角</span>
        </button>
      </div>
    </header>
    <div className="terrain-body">
      <div className="terrain-main">
        <div className="terrain-stage" data-view={view} data-yaw={pose.yaw.toFixed(3)} data-tilt={pose.tilt.toFixed(3)} data-active={highlighted ?? undefined} ref={stage}>
          <svg className="terrain-underlay" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
            <TerrainGrid camera={camera} view={view}/>
          </svg>
          {view !== 'profile' && <canvas ref={canvas} className="terrain-surface" aria-hidden="true"/>}
          <svg className="terrain-overlay" viewBox={`0 0 ${size.width} ${size.height}`} role="group"
            aria-label={axes ? '英雄六维能力百分位，可拖动或使用方向键旋转' : '英雄六维能力百分位'}
            tabIndex={axes ? 0 : undefined} onKeyDown={rotateWithKeys} onPointerDown={start} onPointerMove={rotate}
            onLostPointerCapture={endDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
            <defs>
              <clipPath id={id + '-axis-portrait'}><circle r={portraitRadius}/></clipPath>
              <clipPath id={id + '-badge-portrait'}><circle r="10.5"/></clipPath>
            </defs>
            <g className="terrain-height-axis" data-side={zSide} aria-hidden="true">
              {axes && <path className="terrain-tick" d={pointsPath([heightTickAt(0), heightTickAt(1)])}/>}
              {levels.map(level => {
                const { x, y } = heightTickAt(level);
                return <g key={level}>
                  <path className="terrain-tick" d={'M' + x + ' ' + y + ' h' + zSide * 4}/>
                  <text className="terrain-height-tick" x={x + zSide * 6} y={y + 4} textAnchor={zSide === -1 ? 'end' : 'start'}>{Math.round(level * 100)}%</text>
                </g>;
              })}
              <text className="terrain-axis-name" transform={move(heightTickAt(.5).x + zSide * 34, heightTickAt(.5).y) + ' rotate(' + (zSide * 90) + ')'}
                textAnchor="middle">百分位</text>
            </g>
            {measures.map(([key, label], metric) => {
              const placed = axes?.metricLabels[metric];
              if (placed) return <g key={key}>
                <path className="terrain-axis-leader" d={pointsPath([placed.anchor, placed.label])}/>
                <text className="terrain-axis-metric" x={placed.label.x} y={placed.label.y + 4} textAnchor="middle">{axes?.compact ? metricShortNames[metric] : label}</text>
              </g>;
              const { x, y } = project(metric, 0, 0);
              return <text key={key} className="terrain-axis-metric" x={x} y={y + 21} textAnchor="middle">{size.width < 353 ? metricShortNames[metric] : label}</text>;
            })}
            {view === 'profile' && <ProfileLines terrain={terrain} rows={rows} x={i => project(i, 0, 0).x}
              y={value => project(0, 0, value).y} current={reading} className="terrain-profile-line"/>}
            {shown.map(sample => {
              const { row, cell, value } = sample;
              const top = pointAt(camera, sample);
              const visible = isVisible(sample);
              return <g key={sampleKey(sample)} className="terrain-point" data-terrain-control=""
                data-visible={visible} data-key={sampleKey(sample)} data-hero={row.hero.id} data-metric={cell.key}
                data-value={value} data-linked={reading === row.slot} transform={move(top.x, top.y)}
                style={ink(row)} {...(visible ? tooltipEvents(sample) : {})}>
                {visible && <circle className="terrain-point-mark" r={view === 'profile' ? 3.2 : 8}/>}
              </g>;
            })}
            {badges.map(({sample, box, width, height, compact, tiny, path}) => {
              const visible = isVisible(sample);
              const portrait = !compact || (!tiny && width > 24 + shortName(sample.row).length * 12);
              const nameX = !compact ? 29 : portrait ? 23 : width/2;
              return <g key={sampleKey(sample)} className="terrain-peak-badge" data-terrain-control=""
                data-hero={sample.row.hero.id} data-key={sampleKey(sample)} data-visible={visible}
                data-active={highlighted === sampleKey(sample)} role="button" tabIndex={0}
                aria-label={sample.row.hero.name + ' 个人最高项 ' + sample.cell.label + ' ' + pct(sample.value)}
                style={ink(sample.row)} {...tooltipEvents(sample)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); locate(sample); }
                }}>
                {visible && <path d={path} pointerEvents="none"/>}
                <g transform={move(box.x, box.y)}>
                  <rect width={width} height={height} rx="6"/>
                  {portrait && <g transform={compact ? 'translate(12 11) scale(.75)' : 'translate(14 18.5)'}>
                    <image href={heroPortrait(sample.row.hero.id)} x="-10.5" y="-10.5" width="21" height="21"
                      clipPath={'url(#' + id + '-badge-portrait)'} preserveAspectRatio="xMidYMid slice"/>
                    <circle r="10.5"/>
                  </g>}
                  <text x={nameX} y="15" textAnchor={portrait ? 'start' : 'middle'} className="terrain-badge-name">{shortName(sample.row)}</text>
                  <text x={compact ? width/2 : 29} y={compact ? (tiny ? 29 : 33) : 29}
                    textAnchor={compact ? 'middle' : 'start'} className="terrain-badge-metric">
                    {metricShortNames[sample.metric]} <tspan x={tiny ? width/2 : undefined} dy={tiny ? 14 : 0} className="terrain-badge-value">{pct(sample.value)}</tspan>
                  </text>
                </g>
              </g>;
            })}
            {rows.map(row => {
              const placed = axes?.heroLabels[row.slot];
              const profile = view === 'profile';
              const edge = placed?.anchor ?? { x: (row.slot + .5) * size.width / slots.length, y: size.height - 46 };
              const name = shortName(row);
              const rail = profile || axes?.rail;
              const label = placed?.label ?? edge;
              const side = axes?.heroSide ?? 1;
              return <g key={row.slot} style={ink(row)}>
                {!profile && <g className="terrain-anchor" pointerEvents="none">
                  <path d={pointsPath([edge, label])}/>
                  <circle cx={edge.x} cy={edge.y} r="3"/>
                </g>}
                <g data-terrain-control="" data-hero={row.hero.id}
                  data-linked={row.slot === reading} className="terrain-hero" role="button" tabIndex={0}
                  aria-label={'地形聚焦' + row.hero.name} aria-pressed={row.slot === focus}
                  style={{ '--terrain-hero-ink': row.color } as CSSProperties}
                  transform={move(label.x, label.y)}
                  {...activateControl(() => choose(row))} onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(row); }
                    if (event.key === 'Escape') clear();
                  }}>
                  <circle className="terrain-hero-aura" r={portraitRadius + 2.5}/>
                  <image href={heroPortrait(row.hero.id)} clipPath={'url(#' + id + '-axis-portrait)'}
                    x={-portraitRadius} y={-portraitRadius} width={portraitRadius * 2} height={portraitRadius * 2}
                    preserveAspectRatio="xMidYMid slice"/>
                  <circle className="terrain-hero-ring" r={portraitRadius}/>
                  <text className="terrain-hero-name" x={rail ? 0 : side * (portraitRadius + 4)} y={profile ? 36 : rail ? 23 : 4}
                    style={profile ? {fontSize: Math.min(15, (size.width / slots.length - 6) / name.length)} : undefined}
                    textAnchor={rail ? 'middle' : side === 1 ? 'start' : 'end'}>{name}</text>
                </g>
              </g>;
            })}
          </svg>
          {tooltip && tooltipPoint && <div className="terrain-tooltip" role="tooltip" style={{
            left: clamp(tooltipPoint.x + 13, 5, size.width - 173),
            top: clamp(tooltipPoint.y - 79, 5, size.height - 80),
          }}>
            <strong style={{color:tooltip.row.color}}>{tooltip.row.hero.name} · {tooltip.row.lane}</strong>
            <span>{tooltip.cell.label} <b>{pct(tooltip.value)}</b></span>
            <small>数值 {tooltip.cell.display}　排名 {tooltip.cell.rank}/{tooltip.cell.count}</small>
          </div>}
        </div>
      </div>
      <TerrainAside terrain={terrain} active={active} view={view} clear={clear} locate={locate} highlighted={highlighted}
        inspect={sample => setInspectKey(sample ? sampleKey(sample) : null)}/>
    </div>
  </section>;
}
