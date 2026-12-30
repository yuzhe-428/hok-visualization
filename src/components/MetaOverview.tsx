import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rankHeroes, summarizeLanes } from '../domain/analytics.ts';
import { lanes, metricNames, metrics, type HeroId, type Lane, type MetaData, type Metric, type ProfileData } from '../domain/model.ts';
import { HeroProfile } from './HeroProfile.tsx';
import { Honeycomb, LaneChart, LaneMorph, type Morph } from './MetaCharts.tsx';
import { Icon, Segments, StageHeading } from './ui.tsx';

const metricDescriptions: Partial<Record<Metric, string>> = {
  ban: '该榜单中英雄被禁用的比例',
};

export function MetaOverview({
  meta, profiles, lane, metric, focused, motion, onLane, onMetric, onSelect,
}: {
  meta: MetaData;
  profiles: ProfileData;
  lane: Lane;
  metric: Metric;
  focused: HeroId;
  motion: boolean;
  onLane: (lane: Lane) => void;
  onMetric: (metric: Metric) => void;
  onSelect: (id: HeroId) => void;
}) {
  const { heroes, snapshot } = meta;
  const [showHoneycomb, setShowHoneycomb] = useState(false);
  const [morph, setMorph] = useState<Morph | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const morphSource = useRef<Morph['source'] | null>(null);
  const focusOnSwitch = useRef(false);
  const pool = useMemo(() => heroes.filter((hero) => hero.lanes[0] === lane), [heroes, lane]);
  const ranked = useMemo(() => rankHeroes(pool, metric), [pool, metric]);
  const hero = pool.find((entry) => entry.id === focused) ?? ranked[0];
  const laneShares = useMemo(() => summarizeLanes(heroes), [heroes]);
  const laneCount = laneShares.find((entry) => entry.lane === lane)?.count ?? 0;

  useLayoutEffect(() => {
    if (focusOnSwitch.current) {
      const target = showHoneycomb ? '.meta-lanes button[aria-pressed=true]' : '.lane-node[data-lane="' + lane + '"]';
      panel.current?.querySelector<HTMLElement | SVGElement>(target)?.focus({ preventScroll: true });
      focusOnSwitch.current = false;
    }
    const source = morphSource.current;
    morphSource.current = null;
    if (showHoneycomb && source && svg.current && motion) {
      const b = svg.current.getBoundingClientRect();
      setMorph({
        key: performance.now(),
        source,
        target: [b.left + b.width / 2, b.top + b.height / 2, 23 * Math.min(b.width / 470, b.height / 302)],
      });
    }
  }, [showHoneycomb, lane, motion]);

  function chooseLane(next: Lane, source?: SVGElement) {
    setMorph(null);
    if (showHoneycomb) {
      if (next === lane) {
        focusOnSwitch.current = document.activeElement?.matches(':focus-visible') ?? false;
        setShowHoneycomb(false);
      } else {
        onLane(next);
      }
      return;
    }

    focusOnSwitch.current = source?.matches(':focus-visible') ?? false;
    if (source && motion && !window.matchMedia('(max-width: 630px)').matches) {
      const a = source.getBoundingClientRect();
      morphSource.current = [a.left + a.width / 2, a.top + a.height / 2, a.width * 0.44];
    }
    if (next !== lane) onLane(next);
    setShowHoneycomb(true);
  }

  return (
    <section id="meta" className="stage stage-meta" aria-labelledby="meta-title">
      <StageHeading number="01" title="英雄热度" id="meta-title">
        <span className="scope-tag" title="天元之弈全分段最新榜单">
          <i /> 全分段 <span className="scope-divider" /> <time dateTime={snapshot}>{snapshot.replaceAll('-', '.')}</time>
        </span>
      </StageHeading>
      <div className="meta-grid" data-view={showHoneycomb ? 'lane' : 'overview'}>
        <div ref={panel} className={'panel meta-chart-panel ' + (showHoneycomb ? 'honey-panel' : 'lane-panel')}>
          {!showHoneycomb ? <>
          <div className="plot-heading">
            <div><h3>五路总览</h3><p title="本路基础英雄出场率之和 ÷ 全体基础英雄出场率之和">主分路 · 出场占比</p></div>
            <Icon name="compass" />
          </div>
          <LaneChart shares={laneShares} selected={null} motion={motion} onSelect={chooseLane} />
          <div className="panel-foot lane-foot">
            <span className="swatch-ramp lane-ramp" aria-hidden="true" />
            <span>出场占比 <b>低 → 高</b></span>
          </div>
          </> : <>
          <div className="plot-heading">
            <div><h3>英雄蜂窝</h3><p><span className="gold">{lane}</span> · {laneCount} 位英雄
              {pool.length > laneCount && ' + ' + (pool.length - laneCount) + ' 个形态'}</p></div>
            <Segments label="选择分路" className="meta-lanes" value={lane} onChange={chooseLane}
              options={lanes.map((value) => ({ value, label: value, title: value === lane ? '再次点击返回五路总览' : '查看' + value }))} />
          </div>
          <Segments label="英雄指标" className="metric-switch" value={metric} onChange={onMetric}
            options={metrics.map((value) => ({ value, label: metricNames[value], title: metricDescriptions[value] }))} />
          <Honeycomb heroes={ranked} metric={metric} lane={lane} focused={hero.id}
            motion={motion} morph={morph} svgRef={svg} onSelect={onSelect} />
          <div className="panel-foot honey-foot">
            <span className="swatch-ramp hero-ramp" aria-hidden="true" />
            <span>{metricNames[metric]}排名 <b>外围 → 中心</b></span>
          </div>
          </>}
        </div>
        {showHoneycomb && <HeroProfile hero={hero} group={pool} meta={meta} profiles={profiles} metric={metric} motion={motion} />}
      </div>
      <LaneMorph morph={morph} motion={motion} />
    </section>
  );
}
