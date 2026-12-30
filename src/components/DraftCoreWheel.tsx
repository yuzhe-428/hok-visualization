import type { Hero, HeroId, Lane, RelationData, Zone } from '../domain/model.ts';
import { polar, rad, sector } from '../domain/relation-wheel.ts';
import { heroPortrait } from '../data.ts';
import { draftColors as colors, draftInks as inks, shortName } from './draftVisual.ts';
import { WheelLinks } from './FeaturedOrbit.tsx';
import { LaneIcon } from './ui.tsx';

export type FlowSlot={id:HeroId|null;hero:Hero|null;slot:number;lane?:Lane;banSide?: "ally"|"enemy";disabled:boolean};
export type CoreAnchor=FlowSlot&{zone:Zone;key:string;x:number;y:number;radius:number};
export type CorePort={x:number;y:number};
const teams=['ally','enemy'] as const;
const zones=['ban',...teams] as const;
const zoneInfo={
  ban:{color:'#c5a5fa',ink:'#c5a5fa',label:'禁用',start:-60,end:60},
  ally:{color:colors.synergy,ink:inks.synergy,label:'我方',start:-180,end:-60},
  enemy:{color:colors.threat,ink:inks.threat,label:'敌方',start:60,end:180}
};

export function coreAnchors(slots:Record<Zone,readonly FlowSlot[]>,cx:number,cy:number,r:number):CoreAnchor[]{
  const free=slots.ban.length===0;
  return zones.flatMap(zone=>slots[zone].map(slot=>{
    if(free){
      const angle=(zone==='ally'?-1:1)*(24+slot.slot*33);
      const p=polar(angle*rad,r*.745);
      return {...slot,zone,key:zone+'-'+slot.slot,x:cx+p.x,y:cy+p.y-r*.042,
        radius:Math.min(25,r*.112)};
    }
    const side = slot.banSide ?? (slot.slot<5?'ally':'enemy');
    const order = zone==='ban' ? slots.ban.slice(0,slot.slot).filter(b=>b.banSide===side).length : 0;
    const point = zone==='ban'
      ? polar((side==='ally'?-1:1)*[11,32,8,24,40][order]*rad, r*(order<2?.605:.82))
      : polar((zone==='ally'?-1:1)*(69+slot.slot*22.5)*rad,r*.765);
    return {...slot,zone,key:zone+'-'+slot.slot,x:cx+point.x,y:cy+point.y-(zone==='ban'?0:r*.04),
      radius:zone==='ban'?Math.min(15.6,r*.074):Math.min(20,r*.092)};
  }));
}

type Props={
  data:RelationData;uid:string;cx:number;cy:number;radius:number;anchors:CoreAnchor[];
  focused:HeroId;dragZone:Zone|null;
  highlighted:(anchor:CoreAnchor)=>boolean;
  onHover:(anchor:CoreAnchor,point:CorePort)=>void;onClear:()=>void;
  onSlot:(zone:Zone,slot:number)=>void;
};
export function DraftCoreWheel({data,uid,cx,cy,radius:r,anchors,focused,dragZone,highlighted,onHover,onClear,onSlot}:Props){
  const free=!anchors.some(anchor=>anchor.zone==='ban');
  const visibleZones=free?teams:zones;
  const labelFont=Math.min(free?20:18,Math.max(10,r*(free?.095:.085)));
  const nameFont=Math.min(free?14:12.8,Math.max(8.5,r*(free?.068:.062)));
  const point=(e:{clientX:number;clientY:number})=>({x:e.clientX,y:e.clientY});
  const focusPoint=(node:SVGGElement)=>{const b=node.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};};
  function renderSlot(anchor:CoreAnchor){
    const {zone,hero,slot,x,y,radius}=anchor;
    const info=zoneInfo[zone];
    const label=info.label+(zone==='ban'?' '+(slot+1):anchor.lane)+'，'+(hero?hero.name:zone==='ban'?'禁用英雄':'选人');
    const key=uid+'-core-'+anchor.key;
    const click=()=>{onClear();if(!anchor.disabled)onSlot(zone,slot);};
    const name=hero?shortName(hero.name):(anchor.lane??'');
    return <g key={anchor.key} className="core-slot" data-zone={zone} data-hero-id={hero?.id} data-slot={slot}
      data-empty={!hero} data-highlighted={highlighted(anchor)} data-selected={hero?.id===focused}
      aria-label={label} role="button" tabIndex={anchor.disabled?-1:0} aria-disabled={anchor.disabled} aria-haspopup="dialog"
      onPointerEnter={e=>onHover(anchor,point(e))} onPointerMove={e=>onHover(anchor,point(e))} onPointerLeave={onClear}
      onFocus={e=>onHover(anchor,focusPoint(e.currentTarget))} onBlur={onClear} onClick={click}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();click();}}}>
      <defs><clipPath id={key}><circle cx={x} cy={y} r={radius-1.1}/></clipPath></defs>
      <circle className="core-slot-halo" cx={x} cy={y} r={radius+3} fill="none" stroke={info.color} opacity="0"/>
      <circle className="core-slot-circle" cx={x} cy={y} r={radius}
        fill="#142131" stroke={info.color} strokeWidth={hero?1.6:1} strokeOpacity={hero ? .95 : .48} strokeDasharray={hero?undefined:'2 3'}/>
      {hero?<image href={heroPortrait(hero.id)} x={x-radius+1.1} y={y-radius+1.1} width={2*radius-2.2} height={2*radius-2.2} clipPath={'url(#'+key+')'}/>
        :zone==='ban'?<path d={'M'+(x-3.2)+' '+y+'h6.4 M'+x+' '+(y-3.2)+'v6.4'} stroke={info.color} strokeWidth="1.2" strokeLinecap="round" pointerEvents="none"/>
        :<g transform={'translate('+x+' '+y+') scale('+(free?radius/14:1)+') translate(-6 -6)'} color={info.color} opacity=".82" pointerEvents="none"><LaneIcon lane={anchor.lane!} size={12}/></g>}
      {zone!=='ban'&&<text className="core-slot-name" x={x} y={y+radius+nameFont+2} textAnchor="middle" fill={info.ink} fontSize={nameFont}>{name.length>4?name.slice(0,3)+'…':name}</text>}
    </g>;
  }
  return <g className="core-wheel" role="group" aria-label={free?'双方选人圆盘':'三扇区禁选圆盘'}>
    <circle cx={cx} cy={cy} r={r+3} fill="#0e1827" stroke="#35465d" strokeWidth="1.2"/>
    {visibleZones.map(zone=>{
      const info=zoneInfo[zone];
      const start=free?(zone==='ally'?-180:0):info.start;
      const end=free?(zone==='ally'?0:180):info.end;
      const gap=free?.55:1.8;
      const a=(start+gap)*rad,b=(end-gap)*rad;
      return <g key={zone} className="core-sector" data-wheel-zone={zone} data-drag-over={dragZone===zone} aria-hidden="true">
        <path className="core-sector-fill" d={sector(a,b,r*.145,r-1,free?3:6)}
          transform={'translate('+cx+' '+cy+')'} fill={info.color} fillOpacity=".085" stroke={info.color} strokeOpacity=".48" strokeWidth="1"/>
        <path d={sector(a,b,r-2.5,r,1)}
          transform={'translate('+cx+' '+cy+')'} fill={info.color} pointerEvents="none"/>
        {zone==='ban'&&<path d={'M'+cx+' '+(cy-r*.95)+'V'+(cy-r*.51)} stroke={info.color} strokeDasharray="3 4" strokeOpacity=".58" pointerEvents="none"/>}
      </g>;
    })}
    <WheelLinks anchors={anchors} data={data} cx={cx} cy={cy} radius={r} drag={dragZone!==null} />
    {visibleZones.map(zone=>{
      const info=zoneInfo[zone],slots=anchors.filter(anchor=>anchor.zone===zone);
      const selected=slots.filter(anchor=>anchor.hero).length;
      const labelX=cx+(zone==='ally'?-r*.35:zone==='enemy'?r*.35:0);
      const labelY=cy+(free?-r*.018:zone==='ban'?-r*.35:r*.135);
      return <g key={'slots-'+zone} className="core-locations" data-wheel-zone={zone} role="group" aria-label={info.label+' '+selected+'/'+slots.length}>
        <text x={labelX} y={labelY} textAnchor="middle" fontSize={labelFont} fontWeight="700" fill={info.ink} pointerEvents="none">{info.label}</text>
        <text x={labelX} y={labelY+labelFont+2} textAnchor="middle" fontSize={Math.max(9,labelFont*.79)} fill={info.ink} opacity=".75" pointerEvents="none">{selected} / {slots.length}</text>
        {slots.map(renderSlot)}
      </g>;
    })}
    <circle cx={cx} cy={cy} r={r*.108} fill="#132033" stroke={colors.counter} strokeOpacity=".7" pointerEvents="none"/>
    <g transform={'translate('+(cx-r*.064)+' '+(cy-r*.064)+') scale('+(r*.128/24)+')'} fill="none" stroke={inks.counter} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none">
      <path d="M3 3l4 1 12 12-3 3L4 7zM14.5 20.5l6-6M18 18l3 3M14 8l4-4 3-1-1 4-4 4M10 16l-2 3-3-3 3-3M3.5 14.5l6 6M6 18l-3 3"/>
    </g>
  </g>;
}
