import { useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as d3 from 'd3';
import { axialSpiral, hexagon, pointsPath, type Point } from '../domain/geometry.ts';
import { percentRank, percentage, points, shortHeroName, type LaneShare } from '../domain/analytics.ts';
import { metricNames, type Hero, type HeroId, type Lane, type Metric } from '../domain/model.ts';
import { activate, lanePaths, useCurrent } from './ui.tsx';

const laneCoords: Record<Lane, Point> = {
  对抗路: [149, 61], 打野: [66, 129], 中路: [229, 130], 发育路: [92, 222], 游走: [202, 223],
};
const heatRamp = ['#242c43', '#513544', '#9b4f51', '#db7860'];
const warmth = d3.scaleLinear<string>().domain([0, 0.29, 0.7, 1]).range(heatRamp).clamp(true);
const warmRank = d3.scaleLinear<string>().domain([0, 0.5, 1]).range(['#44546e', '#9b5158', '#e2906f']).clamp(true);

export function LaneChart({ shares, selected, motion, onSelect }: {
  shares: LaneShare[];
  selected: Lane | null;
  motion: boolean;
  onSelect: (lane: Lane, source: SVGElement) => void;
}) {
  const ref = useRef<SVGGElement>(null);
  const current = useCurrent(onSelect);
  useLayoutEffect(() => {
    const domain = d3.extent(shares, (entry) => entry.share ?? 0) as [number, number];
    const color = d3.scaleLinear<string>().domain(domain).range(['#3a3549', '#ad5c4e']);
    const nodes = d3.select(ref.current).selectAll<SVGGElement, LaneShare>('g.lane-node')
      .data(shares, (entry) => entry.lane)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'lane-node').attr('role', 'button').attr('tabindex', 0);
        group.append('title');
        const disk = group.append('g').attr('class', 'lane-disk');
        disk.append('circle').attr('class', 'lane-outer').attr('r', 50);
        disk.append('circle').attr('class', 'lane-surface').attr('r', 44);
        disk.append('path').attr('class', 'lane-emblem').attr('transform', 'translate(-9,-31) scale(.75)');
        disk.append('text').attr('class', 'lane-label').attr('y', 4);
        disk.append('text').attr('class', 'lane-value').attr('y', 24);
        group.attr('transform', 'translate(149,148)').style('opacity', 0);
        return group;
      });
    nodes.attr('data-lane', (entry) => entry.lane)
      .attr('aria-label', (entry) => entry.lane + '，' + entry.count + ' 位英雄，出场占比 ' + percentage(entry.displayShare))
      .on('click', function (_event, entry) { current.current(entry.lane, this); })
      .on('keydown', function (event: KeyboardEvent, entry) {
        activate(event, () => current.current(entry.lane, this));
      });
    nodes.select('title').text((entry) => entry.lane + ' · ' + entry.count + ' 位英雄 · 出场占比 ' + percentage(entry.displayShare));
    nodes.select('.lane-surface').attr('fill', (entry) => color(entry.share ?? 0))
      .attr('stroke', (entry) => d3.color(color(entry.share ?? 0))?.brighter(0.8).formatHex() ?? null);
    nodes.select('.lane-emblem').attr('d', (entry) => lanePaths[entry.lane]);
    nodes.select('.lane-label').text((entry) => entry.lane);
    nodes.select('.lane-value').text((entry) => percentage(entry.displayShare));
    nodes.interrupt('lanes').transition('lanes').duration(motion ? 520 : 0)
      .delay((_entry, index) => motion ? index * 42 : 0).ease(d3.easeCubicOut)
      .attr('transform', (entry) => 'translate(' + laneCoords[entry.lane] + ')').style('opacity', 1);
  }, [shares, motion, current]);
  useLayoutEffect(() => {
    d3.select(ref.current).selectAll<SVGGElement, { lane: Lane }>('.lane-node')
      .classed('is-selected', (entry) => entry.lane === selected)
      .attr('aria-pressed', (entry) => String(entry.lane === selected));
  }, [selected, shares, motion]);
  return (
    <svg className="lane-chart" viewBox="0 0 300 281" role="group" aria-label="五路出场占比">
      <g className="lane-guides" aria-hidden="true">
        <circle cx="149" cy="145" r="103" />
        <circle cx="149" cy="145" r="78" />
        <path d="M149 29v232M30 145h238M149 61l80 69-27 93H92l-26-94Z" />
        <circle cx="149" cy="145" r="3" />
      </g>
      <g ref={ref} />
    </svg>
  );
}

const hexCenter: Point = [235, 151];
const cellRadius = 25;
const transform = (position: Point) => 'translate(' + position + ')';

export interface Morph {
  key: number;
  source: [number, number, number];
  target: [number, number, number];
}

export function LaneMorph({ morph, motion }: { morph: Morph | null; motion: boolean }) {
  const ref = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    if (!morph || !motion) return;
    const [sx, sy, sr] = morph.source;
    const [tx, ty, tr] = morph.target;
    const start = d3.range(36).flatMap((index) => {
      const angle = index * Math.PI / 18;
      return [sx + sr * Math.cos(angle), sy + sr * Math.sin(angle)];
    });
    const corners = hexagon(tr);
    const end = d3.range(36).flatMap((index) => {
      const a = corners[Math.floor(index / 6)];
      const b = corners[(Math.floor(index / 6) + 1) % 6];
      const t = (index % 6) / 6;
      return [tx + a[0] + (b[0] - a[0]) * t, ty + a[1] + (b[1] - a[1]) * t];
    });
    const path = (coords: number[]) =>
      pointsPath(d3.range(36).map((index) => [coords[index * 2], coords[index * 2 + 1]]));
    const tween = d3.interpolateNumberArray(start, end);
    const selection = d3.select(ref.current);
    selection.attr('d', path(start)).style('opacity', 0.8)
      .transition('travel').duration(395).ease(d3.easeCubicInOut)
      .attrTween('d', () => (t) => path(tween(t)))
      .transition().duration(155).style('opacity', 0);
    return () => { selection.interrupt('travel'); };
  }, [morph, motion]);
  if (!morph || !motion) return null;
  return createPortal(
    <svg className="morph-overlay" aria-hidden="true"><path key={morph.key} ref={ref} /></svg>,
    document.body,
  );
}

export function Honeycomb({ heroes, metric, lane, focused, motion, morph, svgRef, onSelect }: {
  heroes: Hero[];
  metric: Metric;
  lane: Lane;
  focused: HeroId;
  motion: boolean;
  morph: Morph | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelect: (id: HeroId) => void;
}) {
  const ref = useRef<SVGGElement>(null);
  const priorLane = useRef<Lane | null>(null);
  const current = useCurrent(onSelect);
  useLayoutEffect(() => {
    const layout = axialSpiral(heroes.length, cellRadius);
    const targets = heroes.map((hero, index) => {
      const [x, y] = layout[index];
      return { hero, position: [x + hexCenter[0], y + hexCenter[1]] as Point, index };
    });
    const cameFromLane = priorLane.current !== null && priorLane.current !== lane;
    const bridgeDelay = motion && cameFromLane && morph ? 270 : 0;
    priorLane.current = lane;
    const values = heroes.map((hero) => hero[metric]);
    const rank = (hero: Hero) => percentRank(values, hero[metric]) ?? 0;
    const cells = d3.select(ref.current).selectAll<SVGGElement, typeof targets[number]>('.hex-cell')
      .data(targets, (entry) => entry.hero.id)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'hex-cell').attr('role', 'button').attr('tabindex', 0)
          .attr('transform', transform(hexCenter)).style('opacity', 0);
        group.append('path').attr('class', 'hex-face').attr('d', pointsPath(hexagon(cellRadius - 1.65)));
        group.append('path').attr('class', 'hex-detail').attr('d', 'M-5,-11L0,-14L5,-11M-4,15H4');
        group.append('text').attr('class', 'hex-label');
        return group;
      }, (update) => update, (exit) => {
        exit.attr('tabindex', null).attr('role', null).attr('data-rank', null).style('pointer-events', 'none').interrupt('hex')
          .transition('hex').duration(motion ? 220 : 0).style('opacity', 0)
          .attr('transform', transform(hexCenter)).remove();
      });
    cells.style('pointer-events', null).attr('tabindex', 0).attr('role', 'button')
      .attr('data-hero-id', (entry) => entry.hero.id)
      .attr('data-rank', (entry) => entry.index + 1)
      .attr('aria-label', (entry) => entry.hero.name + '，' + metricNames[metric] + ' ' + percentage(entry.hero[metric]))
      .on('click', (_event, entry) => current.current(entry.hero.id))
      .on('keydown', (event: KeyboardEvent, entry) => activate(event, () => current.current(entry.hero.id)));
    cells.select<SVGTextElement>('.hex-label').each(function ({ hero }) {
      const name = shortHeroName(hero.name);
      d3.select(this).selectAll<SVGTSpanElement, string>('tspan').data(name).join('tspan')
        .attr('x', 0).attr('y', (_line, index) => name.length > 1 ? 1 + index * 11 : 5)
        .attr('class', (_line, index) => index ? 'hex-variant' : null).text((line) => line);
    });
    const travel = cells.interrupt('hex').transition('hex')
      .delay((entry) => bridgeDelay + (motion ? Math.min(80, entry.index * 2) : 0))
      .duration(motion ? 475 : 0).ease(d3.easeCubicOut)
      .attr('transform', (entry) => transform(entry.position)).style('opacity', 1);
    travel.select('.hex-face').attr('fill', (entry) => warmth(rank(entry.hero)))
      .attr('stroke', (entry) => warmRank(rank(entry.hero)));
  }, [heroes, metric, lane, motion, morph, current]);
  useLayoutEffect(() => {
    d3.select(ref.current).selectAll<SVGGElement, { hero: Hero }>('.hex-cell')
      .classed('is-focused', (entry) => entry.hero.id === focused)
      .attr('aria-pressed', (entry) => String(entry.hero.id === focused));
  }, [heroes, focused, metric, lane]);
  return (
    <svg ref={svgRef} viewBox="0 0 470 302" className="honey-plot" role="group" aria-label={lane + '英雄蜂窝'}>
      <g className="honey-guides" aria-hidden="true">
        {[51, 95, 136].map((radius) => (
          <path key={radius} d={pointsPath(hexagon(radius))} transform={transform(hexCenter)} />
        ))}
        <path d="M25 151h420M235 15v272" />
      </g>
      <g ref={ref} />
    </svg>
  );
}

const radarAxes = [
  { key: 'pick', label: '出场' },
  { key: 'win', label: '胜率' },
  { key: 'ban', label: '禁用' },
  { key: 'pickDelta', label: '7日变化' },
] as const;

export function MetaRadar({ hero, group, motion }: { hero: Hero; group: Hero[]; motion: boolean }) {
  const axes = useMemo(() => radarAxes.flatMap(({ key, label }) => {
    const value = hero[key];
    return value == null ? [] : [{
      key, label,
      value: key === 'pickDelta' ? points(value) : percentage(value),
      rank: percentRank(group.map((candidate) => candidate[key]), value),
    }];
  }), [hero, group]);
  return <Radar heroName={hero.name} axes={axes} motion={motion} />;
}

export interface RadarAxis {
  key: string;
  label: string;
  value: string;
  rank: number | null;
}

export function Radar({ heroName, axes, motion }: { heroName: string; axes: RadarAxis[]; motion: boolean }) {
  const ref = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const location = (index: number, radius: number): Point => {
      const angle = index * 2 * Math.PI / axes.length;
      return [115 + radius * Math.sin(angle), 75 - radius * Math.cos(angle)];
    };
    const data = axes.map((axis, index) => ({ axis, index }));
    const vertices = data.map(({ axis, index }) => axis.rank == null ? null : location(index, axis.rank * 51));
    const complete = vertices.every((point) => point != null);
    const root = d3.select(ref.current);
    root.selectAll<SVGPathElement, number>('path.radar-grid').data([17, 34, 51]).join('path')
      .attr('class', 'radar-grid').attr('d', (radius) => pointsPath(axes.map((_, i) => location(i, radius))));
    root.selectAll<SVGLineElement, typeof data[number]>('line.radar-axis').data(data, (entry) => entry.axis.key).join('line')
      .attr('class', 'radar-axis').classed('is-missing', ({ axis }) => axis.rank == null).attr('x1', 115).attr('y1', 75)
      .attr('x2', (entry) => location(entry.index, 51)[0]).attr('y2', (entry) => location(entry.index, 51)[1]);
    root.selectAll<SVGTextElement, typeof data[number]>('text.radar-label').data(data, (entry) => entry.axis.key).join('text')
      .attr('class', 'radar-label').classed('is-missing', ({ axis }) => axis.rank == null)
      .attr('x', (entry) => location(entry.index, 68)[0]).attr('y', (entry) => location(entry.index, 64)[1])
      .attr('dy', '0.35em').text(({ axis }) => axis.label + (axis.rank == null ? '·缺失' : ''));
    // A missing axis has no measured radius. Fill only sectors bounded by two
    // measured vertices, and leave the missing wedge open.
    const edges = vertices.flatMap((point, i) => {
      const next = vertices[(i + 1) % vertices.length];
      return point && next ? [[point, next] as [Point, Point]] : [];
    });
    const geometry = complete ? pointsPath(vertices) : edges.map(([a, b]) => 'M' + a.join(',') + ' L' + b.join(',')).join(' ');
    const partialArea = edges.map(([a, b]) => pointsPath([[115, 75], a, b])).join(' ');
    root.selectAll<SVGPathElement, string>('path.radar-partial-area')
      .data(complete ? [] : [partialArea])
      .join('path').attr('class', 'radar-partial-area').attr('d', (path) => path).raise();
    const shape = root.selectAll<SVGPathElement, typeof data>('path.radar-shape')
      .data([data], (entries) => entries.map(({ axis }) => (axis.rank == null ? '!' : '') + axis.key).join())
      .join((enter) => enter.append('path').attr('d', geometry))
      .attr('class', 'radar-shape').classed('is-partial', !complete).raise();
    shape.interrupt('radar').transition('radar').duration(motion ? 310 : 0).attr('d', geometry);
    const measured = data.flatMap(({ axis, index }) => axis.rank == null ? [] : [{ axis, rank: axis.rank, point: location(index, axis.rank * 51) }]);
    const points = root.selectAll<SVGCircleElement, typeof measured[number]>('circle.radar-point')
      .data(measured, (entry) => entry.axis.key)
      .join((enter) => {
        const circle = enter.append('circle').attr('class', 'radar-point').attr('r', 3.2)
          .attr('cx', ({ point }) => point[0]).attr('cy', ({ point }) => point[1]);
        circle.append('title');
        return circle;
      });
    points.select('title').text(({ axis, rank }) => axis.label + ' ' + axis.value + ' · 分路内第 ' + Math.round(rank * 100) + ' 百分位');
    points.raise().interrupt('radar')
      .transition('radar').duration(motion ? 310 : 0)
      .attr('cx', ({ point }) => point[0]).attr('cy', ({ point }) => point[1]);
  }, [axes, motion]);
  return (
    <svg className="radar-chart" viewBox="0 0 230 150" role="img"
      aria-label={heroName + '，分路内百分位雷达，' + axes.map(({ label, value }) => label + ' ' + value).join('，')}>
      <g ref={ref} />
    </svg>
  );
}
