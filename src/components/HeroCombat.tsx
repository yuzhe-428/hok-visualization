import { useMemo } from 'react';
import { percentage, percentRank } from '../domain/analytics.ts';
import type { CombatMetric, Hero, ProfileData } from '../domain/model.ts';
import { combatReading } from '../domain/lineup-combat.ts';
import { Radar } from './MetaCharts.tsx';

const dimensions: Array<{ key: CombatMetric; label: string; unit: string; detail: string }> = [
  { key: 'effectiveDamage', label: '有效伤害', unit: '%', detail: '对敌方英雄造成的有效伤害' },
  { key: 'participation', label: '参团率', unit: '%', detail: '参与击杀数占全队击杀数的比例' },
  { key: 'controlSeconds', label: '控制时长', unit: ' 秒', detail: '对敌方英雄施加控制效果的时长' },
  { key: 'damagePerGold', label: '经济转伤', unit: '', detail: '单位经济转化的有效伤害' },
  { key: 'towerAssists', label: '参与推塔', unit: ' 次', detail: '协助队伍摧毁敌方防御塔的次数' },
  { key: 'objectiveAssists', label: '参与控龙', unit: ' 次', detail: '参与击败暴君、主宰及风暴龙王的次数' },
];

export function HeroCombat({ hero, group, data, motion }: {
  hero: Hero;
  group: Hero[];
  data: ProfileData['combat'];
  motion: boolean;
}) {
  const profile = data?.heroes[hero.id];
  const axes = useMemo(() => dimensions.map(({ key, label, unit, detail }) => {
    const { value } = combatReading(data, hero.id, key);
    const peers = group.map(candidate => combatReading(data, candidate.id, key).value ?? null);
    const formatted = unit === '%' ? percentage(value ?? null) : value == null ? '—'
      : value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + unit;
    return {
      key, label, detail, value: formatted,
      rank: percentRank(peers, value ?? null),
    };
  }), [data, group, hero.id]);

  if (!data || !profile) return <p className="combat-empty">暂无实战数值</p>;
  return <div className="hero-combat">
    <span className="rank-label">
      <svg width="19" height="10" viewBox="0 0 19 10" aria-hidden="true">
        <path d="M1 5H18" stroke="#eac68c" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="9.5" cy="5" r="3.2" fill="#f6d89e"/>
      </svg>
      {hero.lanes[0]}百分位
    </span>
    <Radar heroName={hero.name} axes={axes} motion={motion} />
    <div className="radar-values">
      {axes.map(({ key, label, detail, value }) => <span key={key} title={detail}>{label} <b>{value}</b></span>)}
    </div>
  </div>;
}
