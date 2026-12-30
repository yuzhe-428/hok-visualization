import type { CSSProperties } from 'react';
import { interpolateRgb } from 'd3';
import { measures, type CombatRow } from '../domain/lineup-combat.ts';
import { crystalRadius, type CrystalPlacement, type CrystalProjection } from '../domain/capacity-space.ts';

export const crystalDimensions = [
  { detail: '有效输出占比' },
  { detail: '参与团队击杀的比例' },
  { detail: '场均施加控制的时间' },
  { detail: '单位经济转化的伤害' },
  { detail: '场均参与推塔次数' },
  { detail: '场均参与控龙次数' },
] as const;

export type CrystalModel = { row: CombatRow; placement: CrystalPlacement; mesh: CrystalProjection };
type ViewProps = { dimension: number | null; focus: number | null; linked: number | null; uid: string };
type Face = CrystalProjection['faces'][number];

function transform({ point: [x, y], scale }: CrystalPlacement) {
  return `translate(${x} ${y}) scale(${scale})`;
}

function CrystalAxes({ mesh, dimension, rim }: { mesh: CrystalProjection; dimension: number | null; rim?: boolean }) {
  return <g pointerEvents="none" aria-hidden="true">
    {rim && <circle className="capacity-reference" r={crystalRadius}/>}
    {mesh.axisTips.map(([x, y, z], i) => <g key={measures[i][0]} data-active={i === dimension}>
      <line className="capacity-guide" x1="0" y1="0" x2={x} y2={-y}
        data-side={z < 0 ? 'back' : 'front'} data-active={i === dimension}/>
    </g>)}
  </g>;
}

// 将当前轴放在晶面上层，叠合时五个人共用一条轴。
function ActiveAxis({ mesh, dimension }: { mesh: CrystalProjection; dimension: number | null }) {
  if (dimension === null) return null;
  const [x, y, z] = mesh.axisTips[dimension];
  return <line className="capacity-axis-mark" pointerEvents="none" aria-hidden="true"
    x1="0" y1="0" x2={x} y2={-y} strokeDasharray={z < 0 ? '3 3' : undefined}/>;
}

function CrystalFacet({ face, row, uid, dimension, emphasis }: {
  face: Face; row: CombatRow; uid: string; dimension: number | null;
  emphasis?: 'normal' | 'selected' | 'muted';
}) {
  const { id, axes, normal: [x, y, z], points } = face;
  const light = .33 + .5 * Math.max(0, -.43 * x + .62 * y + .65 * z)
    + .15 * Math.max(0, .73 * x - .23 * y + .55 * z);
  const shade = interpolateRgb(emphasis ? '#192941' : '#203043', row.color);
  const front = z > 0;
  const gradient = uid + '-crystal-' + row.slot + '-' + id;
  return <>
    <defs>
      <linearGradient id={gradient} x1="13%" y1="0%" x2="87%" y2="100%">
        <stop stopColor={shade(Math.min(1, light + (emphasis ? .32 : .22)))}/>
        <stop offset=".56" stopColor={shade(light + .02)}/>
        <stop offset="1" stopColor={shade(light - .11)}/>
      </linearGradient>
    </defs>
    <polygon data-face={id} data-side={front ? 'front' : 'back'} data-slot={row.slot} data-hero={row.hero.id}
      data-dim={dimension !== null && !axes.includes(dimension)}
      className={'capacity-facet' + (emphasis ? ' capacity-shared-facet' : '')} data-emphasis={emphasis}
      points={points} fill={'url(#' + gradient + ')'}
      style={emphasis ? { '--facet-ink': row.color } as CSSProperties : undefined}
      stroke={interpolateRgb(row.color, '#eff7ff')(front ? .34 : .1)}/>
  </>;
}

// 仅让过近的标记沿轴的法线并排，数值沿轴的投影不变。
function separatedDots(models: CrystalModel[], axis: number | null) {
  const offsets = new Map<number, number>();
  if (axis === null || !models.length) return offsets;
  const [dx, dy] = models[0].mesh.axisTips[axis];
  const length = Math.hypot(dx, dy);
  if (length < 1) return offsets;
  const marks = models.flatMap(({ mesh, row }) => {
    const p = mesh.vertices[axis];
    return p ? [{ slot: row.slot, d: (p[0] * dx + p[1] * dy) / length }] : [];
  }).sort((a,b) => a.d - b.d || a.slot - b.slot);
  for (let i = 0; i < marks.length;) {
    let end = i + 1;
    while (end < marks.length && marks[end].d - marks[end - 1].d < 4.65) end++;
    for (let j = i; j < end; j++) offsets.set(marks[j].slot, (j - (i + end - 1) / 2) * 5.1);
    i = end;
  }
  return offsets;
}

function CrystalVertices({ model: { mesh, row }, dimension, onlyActive = false, offset = 0 }: {
  model: CrystalModel; dimension: number | null; onlyActive?: boolean; offset?: number;
}) {
  return <g pointerEvents="none">
    {mesh.vertices.map((vertex, i) => {
      const active = i === dimension;
      if (!vertex || (onlyActive && !active)) return null;
      const [x, y] = vertex;
      const [dx, dy] = mesh.axisTips[i];
      const amount = active ? offset / (Math.hypot(dx, dy) || 1) : 0;
      const cx = x + amount * dy, cy = -y + amount * dx;
      return <g key={i}>
        {amount !== 0 && <line x1={x} y1={-y} x2={cx} y2={cy} stroke="#fff" strokeWidth=".5"/>}
        <circle className="capacity-vertex" data-active={active} data-hero={row.hero.id}
          cx={cx} cy={cy} r={active ? 5.8 : 1.8} fill={row.color}/>
      </g>;
    })}
  </g>;
}

export function Crystal({ model, dimension, focus, linked, uid, separation }: ViewProps & {
  model: CrystalModel; separation: number;
}) {
  const { row, placement, mesh } = model;
  return <g className="capacity-crystal" transform={transform(placement)}
    data-slot={row.slot} data-hero={row.hero.id} data-focused={focus === row.slot} data-linked={linked === row.slot}
    data-shaded={focus !== null && focus !== row.slot && linked !== row.slot}
    style={{ '--hero-ink': row.color, '--crystal-separation': separation } as CSSProperties}>
    <circle r={crystalRadius} className="capacity-grab-point"/>
    <CrystalAxes mesh={mesh} dimension={dimension} rim/>
    {mesh.faces.map(face => <CrystalFacet key={face.id} face={face} row={row} uid={uid} dimension={dimension}/>)}
    <ActiveAxis mesh={mesh} dimension={dimension}/>
    <CrystalVertices model={model} dimension={dimension}/>
  </g>;
}

function sphereGrid(tips: CrystalProjection['axisTips']) {
  const [horizontal, depth, up] = tips;
  const latitudes = [-.68, -.35, 0, .35, .68].map(latitude => ({
    first: horizontal, second: depth, latitude, equator: latitude === 0,
  }));
  const meridians = [0, Math.PI / 3, Math.PI * 2 / 3].map(angle => ({
    first: horizontal.map((value, axis) => value * Math.cos(angle) + depth[axis] * Math.sin(angle)),
    second: up, latitude: 0, equator: false,
  }));
  const paths = { near: [] as string[], far: [] as string[], equator: [] as string[] };
  const screen = ([x, y]: readonly number[]) => x.toFixed(2) + ' ' + (-y).toFixed(2);
  for (const { first, second, latitude, equator } of [...latitudes, ...meridians]) {
    const radius = Math.sqrt(1 - latitude ** 2);
    const ring = Array.from({ length: 48 }, (_, index) => {
      const angle = index * 2 * Math.PI / 48;
      const u = radius * Math.cos(angle), v = radius * Math.sin(angle);
      return up.map((component, axis) => first[axis] * u + second[axis] * v + component * latitude);
    });
    let previous: keyof typeof paths | undefined;
    ring.forEach((point, i) => {
      const next = ring[(i + 1) % ring.length];
      const side = point[2] + next[2] < 0 ? 'far' : equator ? 'equator' : 'near';
      if (side !== previous) paths[side].push('M' + screen(point));
      paths[side].push('L' + screen(next));
      previous = side;
    });
  }
  return { near: paths.near.join(' '), far: paths.far.join(' '), equator: paths.equator.join(' ') };
}

export function SharedCrystals({ models, dimension, focus, linked, uid }: ViewProps & { models: CrystalModel[] }) {
  const reference = models[0];
  if (!reference) return null;
  const sphere = uid + '-sphere';
  const halo = sphere + '-halo';
  const rim = sphere + '-rim';
  const highlighted = focus ?? linked;
  const grid = sphereGrid(reference.mesh.axisTips);
  const offsets = separatedDots(models, dimension);
  const layered = models.flatMap(({ row, mesh }) => mesh.faces.map(face => ({ row, face })))
    .sort((a, b) => a.face.depth - b.face.depth);
  return <g className="capacity-shared" transform={transform(reference.placement)}>
    <defs>
      <radialGradient id={halo}>
        <stop offset=".68" stopColor="#58bdea" stopOpacity="0"/>
        <stop offset=".84" stopColor="#58bdea" stopOpacity=".25"/>
        <stop offset="1" stopColor="#58bdea" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id={sphere} cx="47%" cy="37%" r="62%">
        <stop stopColor="#539dd0" stopOpacity=".06"/>
        <stop offset=".76" stopColor="#3f90c5" stopOpacity=".14"/>
        <stop offset="1" stopColor="#83d3f7" stopOpacity=".27"/>
      </radialGradient>
      <linearGradient id={rim} x1="12%" y1="0%" x2="82%" y2="100%">
        <stop stopColor="#b8edff"/>
        <stop offset=".5" stopColor="#66b5df"/>
        <stop offset="1" stopColor="#94d9fb"/>
      </linearGradient>
    </defs>
    <circle r={crystalRadius * 1.19} fill={'url(#' + halo + ')'} pointerEvents="none"/>
    <circle className="capacity-sphere-hit" r={crystalRadius} fill={'url(#' + sphere + ')'} stroke={'url(#' + rim + ')'}/>
    <g className="capacity-sphere-grid" pointerEvents="none" aria-hidden="true">
      <circle className="capacity-sphere-rim" r={crystalRadius - 1.4}/>
      <path className="capacity-grid-far" d={grid.far}/>
      <path className="capacity-grid-near" d={grid.near}/>
      <path className="capacity-grid-equator" d={grid.equator}/>
    </g>
    <CrystalAxes mesh={reference.mesh} dimension={dimension}/>
    {layered.map(({ row, face }) => <CrystalFacet key={row.slot + '-' + face.id} face={face} row={row}
      uid={uid} dimension={dimension} emphasis={highlighted === null ? 'normal' : highlighted === row.slot ? 'selected' : 'muted'}/>)}
    <ActiveAxis mesh={reference.mesh} dimension={dimension}/>
    {[...models].sort((a,b) => Number(a.row.slot === highlighted) - Number(b.row.slot === highlighted))
      .map(model => <CrystalVertices key={model.row.slot} model={model} dimension={dimension}
      offset={offsets.get(model.row.slot)} onlyActive={focus !== null && focus !== model.row.slot}/>)}
  </g>;
}
