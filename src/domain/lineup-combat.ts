import { percentRank, percentage } from './analytics.ts';
import { lanes, type CombatMetric, type Hero, type ProfileData } from './model.ts';

export const laneColors = ['#82baff','#c5a5fa','#6fddcd','#f49b8b','#edc57e'];

export const measures = [
  ['effectiveDamage','有效伤害','%'], ['participation','参团率','%'],
  ['controlSeconds','控制时长','秒'], ['damagePerGold','经济转伤',''],
  ['towerAssists','参与推塔','次'], ['objectiveAssists','参与控龙','次'],
] as const satisfies ReadonlyArray<readonly [CombatMetric,string,string]>;

export type CombatData = NonNullable<ProfileData['combat']>;

// 原始记录和估算分开保存，实测值（含 0）优先。
export function combatReading(data: CombatData | undefined, id: number, key: CombatMetric) {
  const measured = data?.heroes[id]?.[key];
  const estimate = key === 'controlSeconds' && measured == null
    ? data?.controlEstimates?.[id] : undefined;
  return { value: measured ?? estimate?.seconds, estimate };
}

export function combatLabel(value:number|undefined, unit:string) {
  if (value==null) return '—';
  return unit==='%' ? percentage(value) : value.toFixed(2)+unit;
}

// 与档案使用同一套主分路分组。兼任时在所选分路中加入该英雄，自身只计一次。
export function combatRows(team:readonly (Hero|null)[],pool:Hero[],data:CombatData) {
  return team.flatMap((h,i)=>{
    if (!h) return [];
    const lane=lanes[i];
    const peers=pool.filter(other=>other.lanes[0]===lane && other.id!==h.id);
    const stats=data.heroes[h.id];
    const cells=measures.map(([key,label,unit])=>{
      const {value,estimate}=combatReading(data,h.id,key);
      const others=peers.map(other=>combatReading(data,other.id,key).value)
        .filter((v):v is number=>v!=null&&Number.isFinite(v));
      const rank=value==null?null:1+others.filter(v=>v>value).length;
      const count=others.length+(value==null?0:1);
      const percentile=value==null?null:percentRank([...others,value],value);
      const display=combatLabel(value,unit);
      return {key,label,display,estimated:!!estimate,rank,count,percentile};
    });
    return [{hero:h,slot:i,lane,stats,color:laneColors[i],cells}];
  });
}
export type CombatRow=ReturnType<typeof combatRows>[number];
