import {useId, useRef, useState, type KeyboardEvent} from 'react';
import {measures, type CombatRow} from '../domain/lineup-combat.ts';
import {heroPortrait} from '../data.ts';
import {Icon} from './ui.tsx';
import '../styles/team-radial.css';

const combatGroups = [
  { name:'团战控制', short:'团战', symbol:'◆', indices:[1,2] },
  { name:'输出效率', short:'输出', symbol:'●', indices:[0,3] },
  { name:'运营推进', short:'运营', symbol:'▲', indices:[4,5] },
] as const;
const center=170,inner=48,span=76,step=Math.PI/3;
const sectors=[combatGroups[1],combatGroups[0],combatGroups[2]].flatMap(group=>group.indices.map(i=>({group,i})));
const polar=(r:number,a:number)=>[center+r*Math.cos(a),center+r*Math.sin(a)] as const;
const path=(r:number,a:number,b:number)=>'M'+polar(r,a).join(' ')+' A'+r+' '+r+' 0 0 1 '+polar(r,b).join(' ');
type RingProps = {
  rows: CombatRow[];
  focus: number | null;
  selected: number | null;
  onFocus: (slot: number | null) => void;
  onPick: (slot: number | null) => void;
};
type Reading = {slot:number; i:number};
const radius = (p:number)=>inner+3+(span-3)*p;
const pct = (p:number | null)=>p===null?'—':(100*p).toFixed(1)+'%';
const shortName = (name:string)=>name.replace(/^元流之子\((.+)\)$/,'元流·$1');
const byKey = (action:()=>void)=>(e:KeyboardEvent<SVGGElement>)=>{
  if ((e.key==='Enter'||e.key===' ') && !e.repeat) {e.preventDefault(); action();}
};

export function TeamRadialRing({rows,focus,selected,onFocus,onPick}:RingProps) {
  const uid=useId().replace(/[^a-z0-9]/gi,'');
  const dialog=useRef<HTMLDialogElement>(null);
  const [large,setLarge]=useState(false);
  const [hover,setHover]=useState<Reading|null>(null);
  const [fixed,setFixed]=useState<Reading|null>(null);
  const [groupHit,setGroupHit]=useState<number|null>(null);
  const [groupOver,setGroupOver]=useState<number|null>(null);
  const litGroup=groupOver??groupHit;
  const reading=hover??(fixed?.slot===selected ? fixed:null);
  const active=rows.find(r=>r.slot===(hover?.slot??focus??selected));
  const cell=active && reading?.slot===active.slot ? active.cells[reading.i] : null;
  function clear(){onFocus(null);setHover(null);}
  function pick(slot:number,i?:number){
    const off=selected===slot && (i==null||fixed?.i===i);
    setFixed(i==null||off?null:{slot,i});
    onPick(off?null:slot);
  }
  function resize(){
    clear();setGroupOver(null);
    if(large)dialog.current?.close();
    else {setLarge(true);dialog.current?.showModal();}
  }

  const chart = (enlarged:boolean)=>{
    const clip=uid+(enlarged?'large':'small');
    return <div className="ring-body">
      <div className="ring-toolbar">
        <div className="ring-readout">
          {active&&cell?<><b style={{color:active.color}}>{shortName(active.hero.name)}</b>
            <span>{cell.label} {cell.display}</span><strong>{pct(cell.percentile)}</strong>
            {cell.rank!=null&&<span>{active.lane} {cell.rank}/{cell.count}</span>}</>
          :<><span>同分路百分位</span>{litGroup!==null&&<b>{combatGroups[litGroup].name}</b>}</>}
        </div>
        <button type="button" className="ring-zoom" onClick={resize} aria-label={enlarged?'还原同分路表现':'放大同分路表现'}>
          <Icon name={enlarged?'grid':'focus'} size={15}/>{enlarged?'还原':'放大'}
        </button>
      </div>
      <svg className="radial-capacity" viewBox="-12 5 364 330" role="group" aria-label="六项同分路百分位径向柱图">
        <defs><clipPath id={clip}><circle cx={center} cy={center-7} r="23"/></clipPath></defs>
        {[inner,radius(.5),radius(.75),radius(1)].map((r,i)=>
          <circle key={r} cx={center} cy={center} r={r} fill={i===0?'#131f30':'none'}
            stroke={i===1||i===2?'#64758c':'#475d76'} strokeWidth=".85" strokeDasharray={i===1||i===2?'3 4':undefined}/>)}
        {sectors.map(({group,i},s)=>{
          const a=-Math.PI/2+s*step;
          const [lx,ly]=polar(s%3===0?149:165,a);
          const groupIndex=combatGroups.indexOf(group);
          const lit=litGroup===groupIndex;
          const toggle=()=>setGroupHit(old=>old===groupIndex?null:groupIndex);
          return <g key={i} className="radial-sector" data-metric={measures[i][0]} data-active={lit}
            data-muted={litGroup!==null&&!lit}>
            <path d={path(134,a-step/2+.035,a+step/2-.035)} fill="none"
              stroke={lit?'#efce94':'#4b617c'} strokeWidth={lit?2.6:1.8}/>
            <path d={'M'+polar(inner,a-step/2).join(' ')+'L'+polar(130,a-step/2).join(' ')} stroke="#40526b" strokeWidth=".65"/>
            <g className="radial-dimension" role="button" tabIndex={0} aria-label={measures[i][1]}
              aria-pressed={groupHit===groupIndex} onPointerEnter={()=>setGroupOver(groupIndex)}
              onPointerLeave={()=>setGroupOver(null)} onClick={toggle} onKeyDown={byKey(toggle)}>
              <rect x={lx-32} y={ly-10} width="64" height="20" rx="3" fill="transparent"/>
              <text x={lx} y={ly+3.5} textAnchor="middle" fill={lit?'#f6d297':'#d6e4f4'}
                fontSize="10.3" fontWeight="600">{group.symbol} {measures[i][1]}</text>
            </g>
            {rows.map(row=>{
              const p=row.cells[i].percentile,angle=a+(row.slot-2)*.145;
              const from=polar(radius(0),angle),to=polar(radius(p??0),angle);
              const start='M'+from.join(' ')+'L', track=start+polar(radius(1),angle).join(' ');
              const linked=active?.slot===row.slot;
              const show=()=>{onFocus(row.slot);setHover({slot:row.slot,i});};
              const choose=()=>pick(row.slot,i);
              return <g key={row.slot} role="button" tabIndex={0} className="radial-bar"
                data-hero={row.hero.id} data-slot={row.slot} data-metric={measures[i][0]}
                data-percentile={p??'missing'} data-linked={linked} data-muted={!!active&&!linked}
                aria-label={row.hero.name+' '+measures[i][1]+' '+pct(p)}
                aria-pressed={selected===row.slot&&fixed?.i===i}
                onPointerEnter={show} onPointerLeave={clear} onFocus={show} onBlur={clear}
                onClick={choose} onKeyDown={byKey(choose)}>
                <path className="radial-track" d={track} stroke="#304056" strokeWidth="5" strokeLinecap="round"/>
                {p===null?<circle cx={from[0]} cy={from[1]} r="2.4" fill="none" stroke="#98a9bd" strokeDasharray="1 1"/>:
                  p===0?<circle cx={from[0]} cy={from[1]} r="2.3" fill={row.color}/>:
                  <path d={start+to.join(' ')} stroke={row.color} strokeWidth={linked?6.4:5.2} strokeLinecap="round" className="radial-stroke"/>}
                <path d={track} stroke="transparent" strokeWidth="8.6" strokeLinecap="round"/>
              </g>;
            })}
          </g>;
        })}
        <g pointerEvents="none" className="radial-baseline" fontSize="9" textAnchor="middle" fill="#bacce0">
          <text x={center+radius(.5)} y={center-3}>50%</text>
          <text x={center+radius(.75)} y={center+9}>75%</text>
        </g>
        {active?<g pointerEvents="none">
          <image href={heroPortrait(active.hero.id)} x={center-23} y={center-30} width="46" height="46" clipPath={'url(#'+clip+')'}/>
          <circle cx={center} cy={center-7} r="24" fill="none" stroke={active.color}/>
          <text x={center} y={center+33} textAnchor="middle" fill={active.color} fontWeight="700" fontSize="12">{shortName(active.hero.name)}</text></g>:
          <g textAnchor="middle" pointerEvents="none">
            <text x={center} y={center-3} fill="#e9c78f" fontSize="25" fontWeight="700">{rows.length}</text>
            <text x={center} y={center+15} fill="#c6d5e8" fontSize="10">人 · 6 维</text>
          </g>}
      </svg>
      <div className="ring-roster" role="group" aria-label="阵容英雄">
        {rows.map(row=><button key={row.slot} type="button" className="ring-hero" data-slot={row.slot}
          aria-pressed={selected===row.slot} data-linked={active?.slot===row.slot} aria-label={row.hero.name}
          style={{color:row.color}} onClick={()=>pick(row.slot)} onPointerEnter={()=>onFocus(row.slot)} onPointerLeave={clear}
          onFocus={()=>onFocus(row.slot)} onBlur={clear}>
          <img alt="" src={heroPortrait(row.hero.id)}/><b>{shortName(row.hero.name)}</b>
        </button>)}
      </div>
    </div>;
  };
  return <>
    {chart(false)}
    <dialog ref={dialog} className="ring-pop" aria-label="放大径向柱图"
      onClose={()=>{clear();setGroupOver(null);setLarge(false);}}
      onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      {large && chart(true)}
    </dialog>
  </>;
}
