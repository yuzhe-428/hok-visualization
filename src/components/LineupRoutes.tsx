import { scalePoint, linkHorizontal } from 'd3';
import { useState, useRef, useLayoutEffect, useId, type KeyboardEvent } from 'react';
import { heroPortrait } from '../data.ts';
import { lanes, type Hero } from '../domain/model.ts';
import { lineupMembers } from '../domain/hero-traits.ts';
import type { LineupScore, Criterion } from '../domain/lineup-score.ts';

import { laneColors as colors } from '../domain/lineup-combat.ts';
const curve = linkHorizontal();
const shortName = (s:string) => s.replace(/元流之子\((.+?)\)/g,'元流·$1');
type Pair = LineupScore['combos'][number];

function comboLines({a,b,text}:Pair) {
  if (text.includes('掩护')) return [a.name+'掩护', b.name+'持续输出'];
  if (text.includes('刷新大招')) return [a.name+'刷新大招', b.name+'再开团'];
  if (text.includes('一起压塔')) return [a.name+'推塔',b.name+'一起压塔'];
  return text.split('，');
}

function keyboard(handler:()=>void) {
  return (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); handler(); }
  };
}


type Focus = {kind:'row'|'pair'|'column'|'joint'; index:number};

// 每个条件对应一段长度。双人条件用同一段的两种颜色表示。
function ScoreStrip({items, width, height, color, bright}:{
  items:Criterion[]; width:number; height:number;
  color:(id:number)=>string; bright:(item:Criterion)=>boolean;
}) {
  let offset = 0;
  return <g className="score-strip" transform={'translate('+(-width/2)+' 0)'}>
    <rect width={width} height={height} rx={2} fill="#344154"/>
    {items.map((item,i)=>{
      const left=offset;
      const size=width*item.points/20;
      offset+=size;
      const roster=[...item.participants].sort((a,b)=>colors.indexOf(color(a))-colors.indexOf(color(b)));
      const h=height/roster.length;
      return <g key={i} opacity={bright(item)?1:.2}>
        <title>{item.reason+'　'+item.points+' 分'}</title>
        {roster.map((id,k)=><rect key={id} x={left} y={h*k}
          width={size} height={h} fill={color(id)}/>)}
        {i>0&&<path d={'M'+left+' 0 V'+height} stroke="#142031" strokeWidth={1.7}/>}
      </g>;
    })}
  </g>;
}

function Station({items,compact,color}: {items:Criterion[];compact:boolean;color:string}) {
  const stacked=compact||items.length===3;
  const spacing=compact?16:items.length===3?15:64;
  const w=compact?62:items.length===2?138:84;
  const h=compact?8+spacing*items.length:items.length===3?48:32;
  return <g className="score-station">
    <rect x={-w/2} y={-h/2} width={w} height={h} rx={h>38?11:h/2}
      fill="#142131" stroke={color} strokeOpacity=".84"/>
    <rect x={-w/2} y={-h/2} width={w} height={h} rx={h>38?11:h/2} fill={color} opacity=".08"/>
    {items.map((item,i)=>{
      const shift=(i-(items.length-1)/2)*spacing;
      const badge=compact?15:stacked?18:items.length>1?17:18;
      const r=compact?7:stacked?7.5:10.5;
      return <g key={item.task} className="route-credit" data-points={item.points}
        data-members={item.participants.join(',')} transform={stacked?'translate(0 '+shift+')':'translate('+shift+' 0)'}>
        <title>{item.reason+'　'+item.points+' 分'}</title>
        <text x={compact?-10:-14} y={compact?4:5} fontSize={compact?12:14} fill={color} fontWeight={600}>{item.task}</text>
        <rect x={badge-r-1.5} y={-r} width={r*2+3} height={r*2} rx={r} fill={color}/>
        <text x={badge} y={compact?3.8:stacked?4:4.8} fontSize={compact?10.5:stacked?11:13.6} fontWeight={750} fill="#101c2c">{item.points}</text>
      </g>;
    })}
  </g>;
}

export function LineupRoutes({team,score,active,onGroup,onPick,linked,onLink}:{
  linked:number|null; onLink:(i:number|null)=>void;
  team:Hero[]; score:LineupScore; active:number|null;
  onGroup:(index:number)=>void; onPick:(index:number)=>void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-z0-9]/gi,'');
  const [compact,setCompact] = useState(false);
  const [screenHeight,setScreenHeight] = useState(window.innerHeight);
  const [hover,setHover] = useState<Focus|null>(null);
  // 切换同屏总览时，先按新的列宽排版，再由观察器跟踪窗口缩放。
  useLayoutEffect(()=>{
    const narrow=wrap.current!.clientWidth<870;
    if(narrow!==compact)setCompact(narrow);
  });
  useLayoutEffect(()=>{
    const node=wrap.current!;
    const update=()=>setCompact(node.clientWidth<870);
    const resize=new ResizeObserver(update);
    resize.observe(node);
    const fit=()=>setScreenHeight(window.innerHeight);
    window.addEventListener("resize",fit);
    return ()=>{resize.disconnect();window.removeEventListener("resize",fit)};
  },[]);
  const focus:Focus|null=linked!==null?{kind:'row',index:linked}:hover ?? (active===null?null:{kind:'column',index:active});
  const five=lineupMembers(team)!;

  const rows=[0,1,2,3,4];
  const slot=(id:number)=>team.findIndex(h=>h.id===id);
  const color=(id:number)=>colors[slot(id)];
  const earned=score.groups.map(g=>g.parts.filter(p=>p.met));
  const joint=earned[3].find(p=>p.participants.length===2);
  const x=scalePoint<number>().domain(rows.slice(0,4)).range(compact?[144,366]:[226,688]);
  const tight=!compact&&screenHeight<955;
  const rowStep=tight?Math.round(43+Math.max(0,screenHeight-785)*.09):59;
  const top=tight?72:102;
  const y=scalePoint<number>().domain(rows).range(compact?[105,353]:[top,top+4*rowStep]);
  const portrait=compact?15:tight?16:18;
  const pairs=score.combos.map((pair,j)=>{
    const ids=[slot(pair.a.id),slot(pair.b.id)].sort((a,b)=>a-b);
    return {pair,ids,credit:earned[4][j]};
  }).sort((a,b)=>a.ids[0]+a.ids[1]-b.ids[0]-b.ids[1]);
  const contains=(p:Criterion,row:number)=>p.participants.includes(team[row].id);
  function bright(item:Criterion){
    if(!focus)return true;
    if(focus.kind==='row')return contains(item,focus.index);
    if(focus.kind==='pair')return pairs[focus.index]?.credit===item;
    if(focus.kind==='joint')return item===joint;
    return earned[focus.index].includes(item);
  }
  function lit(i:number){
    if(!focus)return true;
    const j=focus.index;
    if(focus.kind==='row')return i===j||earned.some(items=>items.some(p=>contains(p,i)&&contains(p,j)));
    if(focus.kind==='pair')return pairs[j]?.ids.includes(i);
    if(focus.kind==='joint')return joint&&contains(joint,i);
    return earned[j].some(p=>contains(p,i));
  }
  function highlight(kind:Focus['kind'],index:number) {
    const enter=()=>{setHover({kind,index});onLink(kind==='row'?index:null)};
    const leave=()=>{setHover(null);onLink(null)};
    return {onPointerEnter:enter,onPointerLeave:leave,onFocus:enter,onBlur:leave};
  }
  const width=compact?410:1180;
  const height=compact?485:top+4*rowStep+(tight?23:34);
  const endX=compact?405:848;
  const fork=compact?399:761;
  const shared=joint?.participants.map(slot).sort((a,b)=>a-b);
  const splitY=shared?(y(shared[0])!+y(shared[0]+1)!)/2:0;
  return <div className="route-view" ref={wrap}>
    <svg className="score-chart route-map" data-mode="routes" viewBox={'0 0 '+width+' '+height} role="group" aria-label="五人分工与配合得分">
      <defs>{rows.map(i=><clipPath id={uid+'hero'+i} key={i}>
        <circle cx={compact?20:32} cy={y(i)} r={portrait}/>
      </clipPath>)}</defs>
      <text x={compact?9:18} y={tight?28:38} className="route-heading" textAnchor="start">我方英雄</text>
      <path d={'M5 '+(tight?47:68)+' H'+(width-5)} stroke="#2e3c50"/>
      {score.groups.map((g,j)=>{
        const combo=j===4;
        const cx=combo?(compact?53:1034):x(j)!;
        const cy=compact&&combo?426:tight?15:24;
        const select=()=>onGroup(j);
        const small=compact&&!combo;
        const parts=combo?pairs.map(node=>node.credit):[...earned[j]].sort((a,b)=>slot(a.participants[0])-slot(b.participants[0]));
        return <g key={g.name} className="score-mark" role="button" tabIndex={0}
          data-score={g.score} data-index={j} aria-pressed={active===j}
          aria-label={g.name+'，'+g.score+' 分，查看明细'}
          onClick={select} onKeyDown={keyboard(select)} {...highlight('column',j)}>
          {!combo&&<path d={'M'+cx+(tight?' 48 V':' 69 V')+(height-(compact?102:13))} stroke="#3d536e" strokeDasharray="3 5" opacity=".55" pointerEvents="none"/>}
          <rect className="route-focus" x={cx-(small?35:compact?49:74)} y={cy-(tight?15:21)} width={small?70:compact?98:148} height={compact?60:tight?43:56} rx={6}/>
          <g fill={g.score===20?'#dfeaf9':'#f1cb91'} fontWeight={600}>
            <text x={compact?cx:cx-64} y={cy+(compact?-3:6)} fontSize={compact?13:16} textAnchor={compact?'middle':'start'}>{g.name}</text>
            <text x={cx+(compact?-1:37)} y={cy+(compact?18:7)} fontSize={compact?16:20} textAnchor="end">{g.score}</text>
            <text x={cx+(compact?1:39)} y={cy+(compact?18:7)} fontSize={compact?11:13} fontWeight={400} fill="#a5b6ce" textAnchor="start">/20</text>
          </g>
          <g transform={'translate('+cx+' '+(cy+(compact?27:tight?15:18))+')'}>
            <ScoreStrip items={parts} width={compact?61:128} height={compact||tight?6:8} color={color} bright={bright}/>
          </g>
        </g>;
      })}
      {five.map((h,i)=>{
        const cy=y(i)!, c=colors[i], cx=compact?20:32, r=portrait;
        const pick=()=>{setHover(null);onPick(i)};
        const pair=pairs.find(p=>p.ids.includes(i));
        const stops=earned.slice(0,4).flatMap((parts,k)=>{
          const items=parts.filter(p=>p.participants.length===1&&contains(p,i));
          return items.length?[{k,cx:x(k)!,items}]:[];
        });
        const origin=compact?106:146;
        const target=pair?endX:shared?.includes(i)?fork:stops.at(-1)?.cx??origin;
        return <g key={i} className={'lineup-slot route-row'+(lit(i)?'':' route-dim')} role="button" tabIndex={0}
          data-linked={linked===i} data-side="ally" data-lane={lanes[i]} data-hero-id={h.id} aria-haspopup="dialog"
          aria-label={'我方'+lanes[i]+'，替换'+h.name} {...highlight('row',i)} onClick={pick} onKeyDown={keyboard(pick)}>
          <title>{lanes[i]} · {h.name}</title>
          <rect x={1} y={cy-(compact?22:tight?20:25)} width={endX} height={compact?44:tight?40:50} fill="transparent"/>
          <rect className="route-focus" x={1} y={cy-(compact||tight?20:23)} width={origin-3} height={compact||tight?40:46} rx={7}/>
          <image href={heroPortrait(h.id)} x={cx-r} y={cy-r} width={2*r} height={2*r} clipPath={'url(#'+uid+'hero'+i+')'}/>
          <circle cx={cx} cy={cy} r={r+1} stroke={c} strokeWidth="1.7" fill="none"/>
          <text x={compact?42:60} y={cy-4} textAnchor="start" fontSize={compact?(h.name.length>5?10.5:13):(h.name.length>5?13:15)} fontWeight={600} fill="#f0f5fd">{shortName(h.name)}</text>
          <text x={compact?42:60} y={cy+(compact?12:14)} textAnchor="start" fontSize={compact?11:12} fill="#9eafc6">{lanes[i]}</text>
          <path d={'M'+(origin-(compact?8:10))+' '+(cy-2)+' l3 3 3 -3'} stroke="#8799ad" strokeWidth="1.4" fill="none"/>
          {target>origin && <path d={'M'+origin+' '+cy+' H'+target} stroke={c} opacity=".94" strokeWidth={compact?2.2:3}/>}
          {target===origin&&<text x={origin+14} y={cy+5} fontSize={compact?12:14} textAnchor="start" fill="#8195ac">—</text>}
          {stops.map(s=><g key={s.k} data-metric={s.k} transform={'translate('+s.cx+' '+cy+')'}
            opacity={focus?.kind==='column'&&s.k!==focus.index || focus?.kind==='row'&&i!==focus.index ? .38 : 1}>
            <Station items={s.items} compact={compact} color={c}/>
          </g>)}
        </g>;
      })}
      {joint&&shared&&<g className={'route-credit route-joint'+(bright(joint)?'':' route-dim')}
        data-metric="3" data-points={joint.points} data-members={joint.participants.join(',')} {...highlight('joint',0)}>
        <title>{joint.reason+'　'+joint.points+' 分'}</title>
        {shared.map((i,k)=>{
          const sx=fork;
          const p='M'+sx+' '+y(i)+' V'+splitY+(compact?'H391':'H773');
          return <g key={i}>
            <path d={p} stroke="#131e2e" strokeWidth={5} fill="none"/>
            <path d={p} stroke={colors[i]} strokeWidth={2.3} fill="none"/>
            <circle cx={sx} cy={y(i)} r={3} fill={colors[i]}/>
            {!compact&&<path d={'M799 '+splitY+' h-28'} stroke={colors[i]} strokeWidth={2} transform={'translate(0 '+(k?1:-1)+')'}/>}
          </g>;
        })}
        <g transform={'translate('+(compact?367:804)+' '+splitY+')'}>
          <rect x={compact?-28:-34} y={-11} width={compact?56:68} height={22} rx={11} fill="#233348" stroke="#8b9eb6"/>
          <text y="4.6" fontSize={compact?11.5:13} fill="#e8f1fd" fontWeight="600">{'分工 '+joint.points}</text>
        </g>
      </g>}
      {[0,1].map(j=>{
        const node=pairs[j];
        const mid=compact?432:tight?top+rowStep*(.88+2.24*j):154+j*132;
        const bx=compact?108+j*151:944, bw=compact?146:218;
        const on=!focus||Boolean(node&&bright(node.credit));
        const parts=node?comboLines(node.pair).map(shortName):['—'];
        return <g key={j} className={'route-combo'+(on?'':' route-dim')} {...(node?highlight('pair',j):{})}>
          {node&&!compact&&node.ids.map((i,k)=>{
            const d=curve({source:[endX,y(i)!],target:[bx-17,mid+(k?10:-10)]})!;
            return <g key={i}>
              <path d={d} stroke="#121d2c" strokeWidth={8} fill="none"/>
              <path d={d} stroke={colors[i]} strokeWidth={3} fill="none"/>
            </g>;
          })}
          <rect x={bx} y={mid-(compact?43:40)} width={bw} height={compact?86:80} rx={9}
            fill={node?'#1b283a':'none'} stroke={node?'#394b62':'#526479'} strokeDasharray={node?undefined:'5 5'}/>
          {node&&<g transform={'translate('+(bx+(compact?bw/2:0))+' '+(mid-(compact?23:0))+')'}
            className="route-credit" data-metric="4" data-points={node.credit.points} data-members={node.credit.participants.join(',')}>
            <title>{node.credit.reason+'　'+node.credit.points+' 分'}</title>
            {!compact&&<circle r={21} fill="#131e2e"/>}
            {node.ids.map((i,k)=><path key={i} d={compact?(k?'M20 0H64':'M-64 0H-20'):(k?'M-20 2 A20 20 0 0 0 20 2':'M-20 -2 A20 20 0 0 1 20 -2')}
              stroke={colors[i]} strokeWidth={3} strokeLinecap="round" fill="none"/>)}
            <text y={compact?4.6:6} fontWeight={700} fontSize={compact?13.5:17} fill="#f1f6fd">{node.credit.points}</text>
          </g>}
          {parts.map((s,t)=><text key={t} x={bx+bw/2+(compact||!node?0:10)} y={mid+5+(compact&&node?12:0)+(t-(parts.length-1)/2)*(compact?20:25)}
            fill={node?color(t?node.pair.b.id:node.pair.a.id):'#9eafc6'} fontSize={Math.min(compact?13:15,(bw-(compact?12:38))/s.length)} fontWeight={600}>{s}</text>)}
        </g>;
      })}
    </svg>
  </div>;
}
