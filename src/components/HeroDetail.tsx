import { useMemo } from 'react';
import { percentage } from '../domain/analytics.ts';
import { highlightMatchMinimum, rankHeroPairs } from '../domain/draft-relations.ts';
import type { Hero, HeroId, MetaData, Metric, ProfileData, RelationData } from '../domain/model.ts';
import { HeroProfile } from './HeroProfile.tsx';
import { HeroBadge, Icon, LaneIcon } from './ui.tsx';

const pairSections = [
  { key: 'synergy', title: '最佳搭档', table: '同队记录', rate: '同队时胜率' },
  { key: 'opponents', title: '最难打的对手', table: '遇敌记录', rate: '遇到他时我的胜率' },
] as const;

export function HeroDetail({ hero, heroesById, meta, profiles, relations, metric, motion, onOpen, onBack }: {
  hero: Hero;
  heroesById: ReadonlyMap<HeroId, Hero>;
  meta: MetaData;
  profiles: ProfileData;
  relations: RelationData;
  metric: Metric;
  motion: boolean;
  onOpen: (id: HeroId) => void;
  onBack: () => void;
}) {
  const group = useMemo(() => meta.heroes.filter((entry) => entry.lanes[0] === hero.lanes[0]), [meta.heroes, hero.lanes]);
  const sections = useMemo(() => pairSections.map((section) => {
    const rows = rankHeroPairs(relations, hero.id, section.key).flatMap((row) => {
      const other = heroesById.get(row.id);
      return other ? [{ ...row, hero: other }] : [];
    });
    return { ...section, rows, featured: rows.find(({ matches }) => matches >= highlightMatchMinimum) };
  }), [relations, hero.id, heroesById]);

  return <main id="hero-detail" className="shell hero-detail" aria-labelledby="hero-detail-title">
    <button type="button" className="button button-quiet detail-back" onClick={onBack}>
      <Icon name="arrow" size={16} /> 返回
    </button>
    <div className="hero-detail-cards">
      <section className="panel detail-card detail-current" aria-label="当前英雄">
        <HeroBadge name={hero.name} />
        <div>
          <h1 id="hero-detail-title" tabIndex={-1}>{hero.name}</h1>
          <p className="detail-hero-lanes"><LaneIcon lane={hero.lanes[0]} size={14} />{hero.lanes.join(' / ')}</p>
        </div>
      </section>
      {sections.map(({ key, title, rate, featured, rows }) => <section className={'panel detail-card detail-pair ' + key} key={key}>
        <h2>{title}</h2>
        {featured ? <button type="button" className="detail-pair-link" aria-label={'查看' + title + ' ' + featured.hero.name}
          onClick={() => onOpen(featured.id)}>
          <HeroBadge name={featured.hero.name} />
          <span className="detail-pair-identity"><strong>{featured.hero.name}</strong><small>{featured.matches.toLocaleString('zh-CN')} 场</small></span>
          <span className="detail-pair-rate"><b>{percentage(featured.rate)}</b><small>{rate}</small></span>
        </button> : <p>{rows.length ? '达到场次门槛的配对不足' : '暂无历史记录'}</p>}
      </section>)}
    </div>
    <p className="detail-pair-source">天元之弈 · 卡片配对 ≥ {highlightMatchMinimum} 场</p>
    <HeroProfile hero={hero} group={group} meta={meta} profiles={profiles}
      metric={metric} motion={motion} showIdentity={false} />
    <details className="panel hero-pair-history" key={hero.id}>
      <summary>历史配对榜 <Icon name="chevron" size={16} /></summary>
      <div className="hero-pair-tables">
        {sections.map(({ key, table, rate, rows }) => <section key={key}>
          <h3>{table}</h3>
          {rows.length ? <div className="hero-pair-scroll">
            <table aria-label={table}>
              <thead><tr><th scope="col">英雄</th><th scope="col">{rate}</th><th scope="col">历史场次</th></tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id}>
                <th scope="row"><button type="button" onClick={() => onOpen(row.id)}>{row.hero.name}</button></th>
                <td>{percentage(row.rate)}</td>
                <td>{row.matches.toLocaleString('zh-CN')}{row.matches < highlightMatchMinimum && <small>低样本</small>}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p>暂无历史记录</p>}
        </section>)}
      </div>
    </details>
  </main>;
}
