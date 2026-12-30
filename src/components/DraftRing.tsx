import { useMemo, useState, useRef, useId, type PointerEvent as ReactPointer } from 'react';
import { heroPortrait } from '../data.ts';
import { draftSlots, zoneOf } from '../domain/draft.ts';
import { allowedSlot, banSides, mapSide, moveProblem } from '../domain/draft-order.ts';
import { lanes, zoneNames, zoneColors, type Draft, type Hero, type HeroId, type RelationData, type Zone } from '../domain/model.ts';
import { angleAt, colors, columns, heatColor, heatStart, heatEnd, members, nodeRadius, pairs,
  polar, rad, ribbon, sector, strongPairs, type Link, type Team } from '../domain/relation-wheel.ts';
import { activate, LaneIcon, Tooltip, type Tip } from './ui.tsx';
import '../styles/relation-wheel.css';

type Props = {
  heroes: Hero[];
  roster: ReadonlyMap<HeroId,Hero>;
  data: RelationData;
  draft: Draft;
  ordered: boolean;
  red: boolean;
  banLimit: number;
  motion: boolean;
  focused: HeroId;
  onInspect: (id: HeroId) => void;
  onDrop: (id:HeroId, zone:Zone | 'return' | null) => boolean;
  onSlot: (zone:Zone, slot:number) => void;
};
type Focus = { id?: number; pair?: Link; row?: number; column?: number; tip?: Tip };
type Drag = { id: number; x: number; y: number; target: Zone | 'return' | null };
type Filter = 'all' | 'team' | 'versus';
const sides = ['ally','enemy'] as const;
const pct = (n:number) => (n*100).toFixed(2) + '%';
const number = (n:number) => n.toLocaleString('zh-CN') + ' 场';
const at = ({x,y}:{x:number;y:number}) => 'translate(' + x + ',' + y + ')';
const xy = (e: ReactPointer) => ({x:e.clientX,y:e.clientY});
const laneTint = ['#eac78e','#9dc6fe','#c8b6ee','#efaf94','#8ed1c5'];
const laneText = (s:string) => s.replace(/^元流之子\((.+)\)$/, '元流·$1');
function banPoint(i:number, red:boolean) {
  const x = [-24,24,-68,68,22,-22,66,-66,110,-110][i];
  return { x:red ? -x : x, y:i < 4 ? -165 : -208 };
}

export function DraftRing({ heroes, roster, data, draft, ordered, red, banLimit, motion, onSlot, onDrop, onInspect }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const base = 'wheel-' + useId().replaceAll(':','');
  const [hover,setHover] = useState<Focus | null>(null);
  const [filter,setFilter] = useState<Filter>('all');
  const [drag,setDrag] = useState<Drag|null>(null);
  const grip = useRef<{id:number; x:number; y:number; moved:boolean} | null>(null);
  const dragged = useRef(false);
  const slots = useMemo(()=>({
    ally:draftSlots(draft,'ally',banLimit,roster), enemy:draftSlots(draft,'enemy',banLimit,roster),
    ban:draftSlots(draft,'ban',banLimit,roster),
  }),[draft,banLimit,roster]);
  const allies = useMemo(()=>members(slots.ally,'ally'),[slots]);
  const enemies = useMemo(()=>members(slots.enemy,'enemy'),[slots]);
  const groups = useMemo(()=>columns(heroes),[heroes]);
  const links = useMemo(()=>pairs(allies,enemies,data),[allies,enemies,data]);
  const mainLinks = useMemo(()=>strongPairs(links),[links]);
  const ink = (team: Team) => zoneColors[mapSide(team,red)];
  const name = (id: number) => roster.get(id)?.name ?? '';
  const focus = drag ? null : hover;
  const active = focus?.id;
  const activePair = focus?.pair;
  const currentRow = focus?.row ?? (activePair?.kind==='versus' ? activePair.a.id
    : active != null && draft.ally.includes(active) ? active : undefined);
  const currentColumn = focus?.column ?? (activePair?.kind==='versus' ? activePair.b.id
    : active != null && !draft.ally.includes(active) ? active : undefined);
  const high = (id:number) => active === id || activePair?.a.id === id || activePair?.b.id === id ||
    currentRow === id || currentColumn === id;
  const visibleLinks = links.filter(d=>{
    if (filter !== 'all' && (filter==='versus') !== (d.kind==='versus')) return false;
    if (activePair) return d.key===activePair.key || mainLinks.has(d.key);
    if (active != null && (draft.ally.includes(active) || draft.enemy.includes(active))) return d.a.id===active || d.b.id===active;
    if (currentRow != null && currentColumn != null && draft.enemy.includes(currentColumn)) {
      return d.a.id===currentRow && d.b.id===currentColumn;
    }
    return mainLinks.has(d.key);
  }).sort((a,b)=>a.strength-b.strength);

  const rings = useMemo(()=>{
    const rows = allies.length ? allies.map(m=>m.id) : [null];
    const depth = allies.length ? (heatEnd-heatStart)/rows.length : 21;
    return rows.map((id,i)=>{
      const outer = heatEnd - depth*i;
      const inner = outer-depth+1.4;
      return { id, mid:(inner+outer)/2, cells:groups.flatMap(g=>g.cells.map(c=>{
        const pair = id == null ? null : data.opponents[id]?.[c.hero.id];
        const rate = id==null ? c.hero.win : pair?.[1] ? pair[0] : null;
        const hidden = id != null && draft.ally.includes(c.hero.id);
        const muted = draft.ban.includes(c.hero.id);
        return { ...c,hidden,muted,rate,n:pair?.[1], d:sector(c.a+.0017,c.b-.0017,inner,outer,1.1),
          fill:hidden ? '#172333' : rate==null ? 'url(#'+base+'-none)' : heatColor(rate) };
      })) };
    });
  },[allies,groups,data,draft,base]);

  function tipPoint(e: ReactPointer) {
    const box=svg.current?.getBoundingClientRect();
    if (!box || box.left < 255 || box.height < 442) return xy(e);
    return {x:box.left-240, y:box.bottom-103};
  }
  function focusHero(id:number, e?:ReactPointer) {
    if (grip.current?.moved) return;
    const hero = roster.get(id)!;
    setHover({id,tip:e && draft.ban.includes(id) ? {...tipPoint(e),title:hero.name,lines:[hero.lanes.join(' / '),'胜率 '+pct(hero.win)]}:undefined});
  }
  function clear() { if (!grip.current?.moved) setHover(null); }
  function choose(zone:Zone, i:number) {
    if (dragged.current) { dragged.current = false; return; }
    setHover(null);
    onSlot(zone,i);
  }
  function grab(e:ReactPointer, id:number) {
    dragged.current = false;
    if (e.button!==0 || !e.isPrimary || (ordered && zoneOf(draft,id))) return;
    grip.current={ id, ...xy(e), moved:false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function destination(e:ReactPointer, id:number):Drag {
    const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    const radius = Math.hypot(p.x,p.y);
    const target = radius > 365 ? null : radius >= heatStart-8 ? 'return'
      : p.y < -134 && Math.abs(p.x) < 134 ? 'ban' : p.x < 0 ? 'ally':'enemy';
    return {id,x:p.x,y:p.y,target};
  }
  function move(e:ReactPointer) {
    const start=grip.current;
    if (!start || (!start.moved && Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)) return;
    start.moved=true;
    setHover(null);
    setDrag(destination(e,start.id));
  }
  function finish(e:ReactPointer) {
    const start=grip.current;
    grip.current=null;
    setDrag(null);
    if (!start?.moved) return;
    dragged.current=true;
    const {target}=destination(e,start.id);
    onDrop(start.id,target);
    window.setTimeout(()=>{dragged.current=false;},0);
  }
  const canDrop = (s:Zone) => drag?.target===s && !moveProblem(draft,drag.id,s,banLimit,ordered,red);

  function rail(team: Team) {
    return <div className={'orbit-rail '+ team} style={{color:ink(team)}}>
      <div className="orbit-roster-title"><span>{zoneNames[team]}</span><b>{draft[team].length} / 5</b></div>
      {slots[team].map((id,i)=>{
        const picked=id!=null;
        const locked=ordered && !picked && !allowedSlot(draft,team,i,red);
        const hero=picked?roster.get(id):null;
        const lane=hero && !hero.lanes.includes(lanes[i])?'未分路':lanes[i];
        const order = picked && team==='ally' ? allies.findIndex(a=>a.id===id)+1 : 0;
        return <button key={i} type="button" className={'orbit-label'+(picked && high(id) ? ' hot':'')}
          style={{top:(50+polar(angleAt(team,i),nodeRadius).y/760*100)+'%'}}
          aria-label={zoneNames[team]+lane+(picked?' · '+name(id):' · 选人')}
          disabled={locked} onPointerEnter={()=>{if(picked) focusHero(id);}} onPointerLeave={clear}
          onFocus={()=>{if(picked)focusHero(id);}} onBlur={clear}
          onClick={()=>choose(team,i)}>
          <span className="orbit-identity"><small><LaneIcon lane={lanes[i]} size={14}/>{lane}</small>
            <b>{picked?laneText(name(id)):'待选'}</b>
          </span>
          <i className="orbit-connector">{order>0 && <em>{order}</em>}</i>
        </button>;
      })}
    </div>;
  }
  function slot(zone:Zone,i:number) {
    const id=slots[zone][i];
    const ban=zone==='ban';
    const side=ban ? (ordered ? mapSide(banSides[i],red) : null) : zone;
    const point=ban ? banPoint(i,red) : polar(angleAt(zone,i),nodeRadius);
    const locked=ordered && id==null && !allowedSlot(draft,zone,i,red);
    const tone=side ? ink(side) : '#b7a2e5';
    const radius=ban ? 17.5 : 29;
    const label=(ban ? (side ? zoneNames[side]:'')+'禁用位 '+(i+1) : zoneNames[zone]+lanes[i])+
      (id==null?'，选人':(ordered?'，查看':'，替换')+name(id));
    return <g key={zone+i} transform={at(point)} role="button" aria-label={label}
      className={'orbit-node '+(id==null?'open':'filled')+(locked?' waiting':'')+
        (id!=null&&high(id)?' hot':'')+(canDrop(zone)?' target':'')}
      data-zone={zone} data-slot={i} data-hero-id={id??undefined} style={{color:tone}}
      aria-disabled={locked} tabIndex={locked?-1:0} aria-haspopup={ordered&&id!=null?undefined:'dialog'}
      onClick={()=>{if (!locked)choose(zone,i);}}
      onKeyDown={e=>activate(e.nativeEvent,()=>{if(!locked)choose(zone,i);})}
      onFocus={()=>{if(id!=null)focusHero(id);}} onBlur={clear}
      onPointerDown={e=>{if(id!=null)grab(e,id);}}
      onPointerEnter={e=>{if(id!=null)focusHero(id,e);}} onPointerLeave={clear}>
      <circle className="orbit-frame" r={radius+1} />
      {id!=null ? <image key={id} href={heroPortrait(id)} x={-radius+1} y={-radius+1}
        width={radius*2-2} height={radius*2-2} preserveAspectRatio="xMidYMid slice"
        clipPath={'url(#'+base+'-face)'} pointerEvents="none"/> :
        <path pointerEvents="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
          d={ban?'M-5 0H5M0-5V5':'M-8 0H8M0-8V8'}/>}
    </g>;
  }

  return <div className="orbit-layout" data-motion={motion?'on':'off'}>
    <div className="orbit-field">
    {rail('ally')}
    <svg ref={svg} className="orbit-wheel" viewBox="-380 -380 760 760" role="group" aria-label="对阵胜率与英雄关系"
      onPointerMove={move} onPointerUp={finish} onPointerCancel={()=>{setDrag(null);grip.current=null;setHover(null);}}
      onPointerLeave={clear}>
      <defs>
        <clipPath id={base+'-face'} clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath>
        <pattern id={base+'-none'} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V6" stroke="#91a3bd" strokeWidth="2"/>
        </pattern>
        <linearGradient id={base+'-heat'}>{colors.map((color,i)=><stop key={i} offset={i/4} stopColor={color}/>)}</linearGradient>
        <linearGradient id={base+'-gold'} x1="0%" x2="100%">
          <stop stopColor="#eaa55f"/><stop offset=".5" stopColor="#ffde9a"/><stop offset="1" stopColor="#e9a65f"/>
        </linearGradient>
      </defs>
      <circle r="263" className="orbit-disc"/>
      {groups.map(g=> {
        const p=polar(g.mid,366);
        return <g key={g.lane} className="orbit-lane">
          <path fill={laneTint[g.i]} d={sector(g.start,g.end,345,348,1.5)}/>
          <text x={p.x} y={p.y} fill={laneTint[g.i]}>{g.lane}</text>
        </g>;
      })}
      {rings.map((row,j)=><g key={row.id ?? 'initial'} className="orbit-band"
        data-row={row.id} opacity={currentRow!=null && row.id!==currentRow ? .2:1}>
        {row.cells.map(c=>{
          const selected=currentColumn===c.hero.id;
          return <path key={c.hero.id} d={c.d} fill={c.fill} data-column={c.hero.id}
            className="orbit-cell" stroke={selected?'#fff4ca':'none'} strokeWidth="1.8"
            opacity={c.muted ? .15:currentColumn!=null && !selected && currentRow==null ? .48:1}
            onPointerDown={e=>grab(e,c.hero.id)}
            onClick={()=>{if(!dragged.current)onInspect(c.hero.id);}}
            onPointerEnter={e=>{
              if (grip.current?.moved) return;
              const hero=c.hero.name;
              const title=row.id==null || c.hidden ? hero : name(row.id)+' 对阵 '+hero;
              const lines=c.hidden?['我方 · '+c.hero.lanes.join(' / ')]:
                row.id==null?[c.hero.lanes.join(' / '),'胜率 '+pct(c.hero.win)]:
                c.rate==null?['暂无交手记录']:[name(row.id)+'胜率 '+pct(c.rate),'交手 '+number(c.n!)];
              if(c.muted)lines.push('已禁用');
              setHover({row:c.hidden ? c.hero.id : row.id??undefined,column:c.hero.id,tip:{...tipPoint(e),title,lines}});
            }} onPointerLeave={clear}/>;
        })}
        {row.id!=null && <text className="orbit-track-no" x={0} y={-row.mid}>{j+1}</text>}
      </g>)}
      {groups.flatMap(g=>g.cells.filter(c=>draft.enemy.includes(c.hero.id)).map(c=>
        <path key={c.hero.id} fill="#ffe1a4" stroke="#0b1522" strokeWidth="1"
          transform={'rotate('+(c.mid/rad)+')'} d="M-6 -352H6L0 -341Z" pointerEvents="none"/>))}
      {sides.map(team=><g key={team} style={{color:ink(team)}} pointerEvents="none">
        <path d={sector((team==='ally'?-150:30)*rad,(team==='ally'?-30:150)*rad,194,262,15)}
          fill="currentColor" opacity={canDrop(team) ? .26:.055}/>
        {lanes.map((lane,i)=>{
          const a=angleAt(team,i);
          return <path key={lane} d={sector(a-11*rad,a+11*rad,259,262,1.5)} fill="currentColor"
            opacity={slots[team][i]!=null ? .88:.25}/>;
        })}
      </g>)}
      {!links.length && <g className="orbit-center" pointerEvents="none">
        <path d="M-115 -2H-45M45 -2H115" stroke="#3b4960" strokeWidth="1.5"/>
        <text y="0">VS</text>
      </g>}
      <g className="orbit-chords">
        {visibleLinks.map(link=>{
          const same=link.kind!=='versus';
          const color=link.kind==='versus'?'url(#'+base+'-gold)':ink(link.kind);
          return <path key={link.key} d={ribbon(link)} fill={color} stroke={same?color:'#ffdc94'} strokeWidth=".75"
            className="orbit-chord" opacity={activePair ? activePair.key===link.key?1:.12 : high(link.a.id)||high(link.b.id) ? .95:.68}
            onPointerEnter={e=>{
              if(grip.current?.moved)return;
              const a=name(link.a.id),b=name(link.b.id);
              setHover({pair:link,tip:{...tipPoint(e),title:a+(same?' ＋ ':' 对阵 ')+b,
                lines:[(same?'同队胜率':a+'胜率')+' '+pct(link.rate),(same?'同队 ':'交手 ')+number(link.count)]}});
            }} onPointerLeave={clear}/>;
        })}
      </g>
      <g className="orbit-ban" aria-label="禁用区">
        <text x="0" y="-242" className="orbit-ban-label">禁用  {draft.ban.length} / {banLimit}</text>
        {ordered && <line className="ban-divider" x1="0" x2="0" y1="-228" y2="-146"
          stroke="#c5bbdf" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round"/>}
        {slots.ban.map((_,i)=>slot('ban',i))}
      </g>
      {sides.map(team=><g key={team} aria-label={zoneNames[team]}>{slots[team].map((_,i)=>slot(team,i))}</g>)}
      <g className="orbit-scale" pointerEvents="none">
        <text className="orbit-scale-name" y="172">{allies.length?'我方对阵胜率':'英雄胜率'}</text>
        <rect x="-91" y="191" width="182" height="8" rx="4" fill={'url(#'+base+'-heat)'}/>
        <path d="M0 188V202" stroke="#d8e5fa" strokeWidth="1.5"/>
        <text x="-82" y="217">≤40%</text><text y="217">50%</text><text x="82" y="217">≥60%</text>
      </g>
      {drag && <g transform={at(drag)} pointerEvents="none">
        <circle r="26" fill="#122033" stroke="#f8d493" strokeWidth="3"/>
        <image href={heroPortrait(drag.id)} x="-24" y="-24" width="48" height="48" clipPath={'url(#'+base+'-face)'}/>
      </g>}
    </svg>
    {rail('enemy')}
    </div>
    <div className="orbit-key">
      <div role="group" aria-label="连线类型" className="orbit-filters">
        {(['all','team','versus'] as const).map(kind=><button type="button" key={kind}
          aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>
          {kind!=='all' && <i className={kind}/>}
          {{all:'全部',team:'同队配合',versus:'双方对阵'}[kind]}
        </button>)}
      </div>
      <span className="orbit-width"><i/>胜率与 50% 的差距</span>
      {allies.length>0 && <span>外圈由外至内 · 我方 1{allies.length>1?'–'+allies.length:''}</span>}
    </div>
    <Tooltip tip={focus?.tip??null}/>
  </div>;
}
