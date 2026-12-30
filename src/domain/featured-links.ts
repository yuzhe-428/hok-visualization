import {pairEvidence, evidenceFloor, counterFloor, highlightMatchMinimum} from './draft-relations.ts';
import type {Hero,RelationData} from './model.ts';

export type Side='ally'|'enemy';
export type Member={hero:Hero;slot:number;side:Side};
export type FeaturedLink={
  kind:Side|'counter'; from:Member; to:Member; key:string;
  rate:number; count:number; baseline:number; strength:number;
};

export function featuredLinks(teams:Record<Side,Member[]>,data:RelationData) {
  const list:FeaturedLink[]=[];
  function compare(a:Member,b:Member) {
    const together=a.side===b.side;
    const table=together?'synergy':'opponents';
    const left=pairEvidence(data,table,a.hero.id,b.hero.id);
    const right=pairEvidence(data,table,b.hero.id,a.hero.id);
    if(!left || !right || Math.min(left.matches,right.matches)<highlightMatchMinimum) return;
    const delta=(left.effect+(together?right.effect:-right.effect))/2;
    if(together ? delta<evidenceFloor : Math.abs(delta)<counterFloor) return;
    const reverse=!together && delta<0;
    const [from,to,source]=reverse?[b,a,right] as const:[a,b,left] as const;
    const baseline=together?(left.baseline+right.baseline)/2:source.baseline;
    if(!together && (source.rate<=source.baseline || (reverse?left:right).effect>=0)) return;
    list.push({kind:together?a.side:'counter',from,to,rate:source.rate,baseline,
      count:source.matches,strength:Math.abs(delta),key:from.hero.id+'-'+to.hero.id});
  }
  for(const side of [teams.ally,teams.enemy]) side.forEach((a,i)=>side.slice(i+1).forEach(b=>compare(a,b)));
  for(const a of teams.ally) for(const b of teams.enemy) compare(a,b);
  list.sort((a,b)=>b.strength-a.strength || b.count-a.count);
  const best=(kind:FeaturedLink['kind'],limit:number)=>list.filter(p=>p.kind===kind).slice(0,limit);
  const main=[...best('ally',1), ...best('enemy',1), ...best('counter',2)];
  // 额外一条不限定类型，在同一套筛选条件下按修正后的幅度选择。
  const extra=list.find(edge=>!main.includes(edge));
  return extra ? [...main,extra] : main;
}
