import { useState } from 'react';
import { percentage, points } from '../domain/analytics.ts';
import { metricNames, type Hero, type MetaData, type Metric, type ProfileData } from '../domain/model.ts';
import { HeroCombat } from './HeroCombat.tsx';
import { HeroDuration } from './HeroDuration.tsx';
import { MetaRadar } from './MetaCharts.tsx';
import { HeroBadge, Icon, LaneIcon, Segments } from './ui.tsx';

const sides = [{ id: 'blue', name: '蓝方' }, { id: 'red', name: '红方' }] as const;

export function HeroProfile({ hero, group, meta, profiles, motion, metric, showIdentity = true }: {
  hero: Hero;
  group: Hero[];
  meta: MetaData;
  profiles: ProfileData;
  motion: boolean;
  metric: Metric;
  showIdentity?: boolean;
}) {
  const [tab, setTab] = useState<'combat' | 'basic'>(profiles.combat ? 'combat' : 'basic');
  const sideRates = profiles.sides[hero.id];

  return <div className="panel profile-panel">
    <div className="plot-heading"><h3>英雄档案</h3><Icon name="focus" /></div>
    {showIdentity && <div className="profile-identity">
      <HeroBadge name={hero.name} />
      <div>
        <h4>{hero.name}</h4>
        <p title={hero.directoryPlacement ? '名录定位：' + hero.directoryPlacement : undefined}>
          <LaneIcon lane={hero.lanes[0]} size={12} />
          {hero.lanes.join(' / ')}
          {hero.id !== hero.baseId && <span> · 形态</span>}
        </p>
      </div>
      <div className="profile-number"><strong>{percentage(hero[metric])}</strong><span>{metricNames[metric]}</span></div>
    </div>}
    <Segments label="英雄档案内容" className="profile-tabs" value={tab} onChange={setTab}
      options={[{ value: 'combat', label: '实战数值' }, { value: 'basic', label: '基础指标' }]} />
    <div className="profile-data">
      {tab === 'combat' && <HeroCombat hero={hero} group={group} data={profiles.combat} motion={motion} />}
      {tab === 'basic' && <>
        <div className="basic-overview">
          <MetaRadar hero={hero} group={group} motion={motion} />
          <div className="radar-values">
            <span>出场 <b>{percentage(hero.pick)}</b></span>
            <span>胜率 <b>{percentage(hero.win)}</b></span>
            <span>禁用 <b>{percentage(hero.ban)}</b></span>
            <span title={'对比榜单日 ' + meta.comparisonDate}>7日变化 <b>{points(hero.pickDelta)}</b></span>
          </div>
        </div>
        <figure className="side-rates" aria-label="红蓝方胜率">
          <figcaption><b>红蓝方胜率</b></figcaption>
          <div className="side-rate-bars">
            {sides.map(({ id, name }) => {
              const rate = sideRates?.[id];
              return <div key={id} className={'side-rate ' + id}>
                <span>{name}</span><b>{percentage(rate)}</b>
                <i className="side-rate-track" aria-hidden="true">
                  {rate != null && <i style={{ width: percentage(rate) }} />}
                </i>
              </div>;
            })}
          </div>
        </figure>
        <HeroDuration id={hero.id} profile={profiles} sourceInfo={meta.durationSources} />
      </>}
    </div>
  </div>;
}
