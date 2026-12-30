import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { heroPortrait } from '../data.ts';
import { draftSlots, zoneOf } from '../domain/draft.ts';
import { allowedSlot, banSides, mapSide, moveProblem } from '../domain/draft-order.ts';
import { getDraftRecommendations } from '../domain/draft-recommendations.ts';
import { heightCeiling, relationFor, relationLift, type CandidateRelation } from '../domain/draft-relations.ts';
import { lanes, zoneNames, type Draft, type Hero, type HeroId, type Lane, type RelationData, type Zone } from '../domain/model.ts';
import { percentRank } from '../domain/analytics.ts';
import { LinkLegend } from './FeaturedOrbit.tsx';
import { DraftCoreWheel, coreAnchors } from './DraftCoreWheel.tsx';
import { Icon, Tooltip, type Tip } from './ui.tsx';
import { draftColors, draftInks, shortName } from './draftVisual.ts';
import '../styles/draft-balance.css';

type Candidate={
  hero:Hero; side:'threat'|'pick'; lane:Lane; fitLane?:Lane; strength:number;
  pickStrength:number; relation:CandidateRelation; prior:boolean; dual:boolean;
};
type Bead=Candidate&{x:number;y:number;r:number;key:string};
type Arc={d:string;color:string;key:string;kind:'synergy'|'threat'|'counter'|'dual'};
type Props={
  ordered:boolean;red:boolean;heroes:Hero[];draft:Draft;roster:ReadonlyMap<HeroId,Hero>;
  data:RelationData;banLimit:number;motion:boolean;focused:HeroId;
  onInspect:(id:HeroId)=>void;onDrop:(id:HeroId,target:Zone|'return'|null)=>boolean;
  onSlot:(zone:Zone,slot:number)=>void;
};
const {threat:threatColor,synergy:synergyColor,counter:gold}=draftColors;
const pp=(v:number|null)=>v===null?'缺失':(v>0?'+':'')+(v*100).toFixed(1)+' pp';
const order=(a:Candidate,b:Candidate)=>b.strength-a.strength||b.hero.contest-a.hero.contest||a.hero.id-b.hero.id;
const beadRadius=(hero:Hero,compact:boolean)=> (compact?8:11.5)+Math.sqrt(Math.max(0,hero.pick))*(compact?3.5:6);
function placeBalls(items:Candidate[],lane:number,cx:number,space:number,half:number,compact:boolean,scale:number) {
  const placed:Bead[]=[];
  for(const item of items){
    const r=beadRadius(item.hero,compact)*scale;
    const x=cx+(item.side==='pick'?-1:1)*(space+half*relationLift(item.strength));
    let y=0;
    for(let j=0;j<300;j++){
      y=j===0?0:Math.ceil(j/2)*(j%2===1?1:-1);
      if(placed.every(p=>Math.hypot(p.x-x,p.y-y)>=p.r+r+5))break;
    }
    placed.push({...item,x,y,r,key:item.side+'-'+lane+'-'+item.hero.id});
  }
  const min=Math.min(0,...placed.map(p=>p.y-p.r)), max=Math.max(0,...placed.map(p=>p.y+p.r));
  return {beads:placed,extent:max-min,center:(min+max)/2};
}

export function DraftBalance({ordered,red,heroes,draft,roster,data,banLimit,motion,focused,onInspect,onDrop,onSlot}:Props){
  const root=useRef<HTMLDivElement>(null),plot=useRef<HTMLDivElement>(null);
  const uid=useId().replace(/[^a-z0-9]/gi,'');
  const [width,setWidth]=useState(1100);
  const [overview,setOverview]=useState(false);
  const [hover,setHover]=useState<Bead|null>(null),[tip,setTip]=useState<Tip|null>(null);
  const [menu,setMenu]=useState<{bead:Candidate;x:number;y:number}|null>(null);
  const [arcs,setArcs]=useState<Arc[]>([]);
  const [dragZone,setDragZone]=useState<Zone|null>(null);
  const [dragPoint,setDragPoint]=useState<{hero:Hero;x:number;y:number}|null>(null);
  const gesture=useRef<{bead:Candidate;x:number;y:number;moved:boolean}|null>(null);
  useLayoutEffect(()=>{
    const node=plot.current!;
    const update=()=>{setWidth(Math.max(280,Math.floor(node.clientWidth)));setOverview(Boolean(node.closest('.overview-mode')));};
    update();
    const observer=new ResizeObserver(update);observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const compact=width<800||overview, count=compact?3:5, cx=width/2;
  const stacked=width<740;
  const diameter=Math.round(stacked?Math.min(width-6,380):Math.min(452,Math.max(320,width*.35)));
  const space=stacked?19:diameter/2+32;
  const half=cx-space-(compact?19:23);
  const axisStart=stacked?diameter+12:0;
  const rowSize=stacked?84:Math.max(84,Math.ceil(diameter/5)+5);
  const ally=useMemo(()=>draft.ally.flatMap(id=>roster.get(id)??[]),[draft.ally,roster]);
  const enemy=useMemo(()=>draft.enemy.flatMap(id=>roster.get(id)??[]),[draft.enemy,roster]);
  const candidates=useMemo(()=>heroes.filter(h=>!zoneOf(draft,h.id)),[heroes,draft]);
  const relations=useMemo(()=>new Map(candidates.map(h=>[h.id,relationFor(h.id,draft,data)])),[candidates,draft,data]);
  const popularity=useMemo(()=>new Map(heroes.map(h=>[h.id,percentRank(heroes.map(x=>x.contest),h.contest)??.5])),[heroes]);
  const recommendations=useMemo(()=>getDraftRecommendations({candidates,ally,enemy,relations,data,popularity,positions:draft.positions}),[candidates,ally,enemy,relations,data,popularity,draft.positions]);
  const ranked=useMemo(()=>{
    return (['pick','threat'] as const).map(side=>candidates.flatMap((hero):Candidate[]=>{
      const relation=relations.get(hero.id)!;
      const prior=!ally.length&&!enemy.length;
      const pickStrength=prior?Math.max(0,hero.win-.5):Math.max(relation.blue,relation.counterMarked?relation.counter.value??0:0);
      const gains=side==='pick'?recommendations.allyGains:recommendations.enemyGains;
      const gain=gains.get(hero.id);
      if(!gain)return [];
      // When an existing flex pick can move, show the candidate in the newly covered lane.
      const lane=gain.opened;
      const fitLane=gain.lane!==lane?gain.lane:undefined;
      const strength=side==='threat'?relation.red:pickStrength;
      return strength>0?[{hero,side,lane,fitLane,strength,pickStrength,prior:side==='pick'&&prior,relation,dual:relation.red>0&&pickStrength>0}]:[];
    }).sort(order));
  },[candidates,relations,recommendations,ally.length,enemy.length]);
  const rows=useMemo(()=>{
    const list=lanes.map((lane,i)=>{
      const enemyCovered=recommendations.coverage.enemy.get(lane);
      const allyCovered=recommendations.coverage.ally.get(lane);
      const locked=Boolean(allyCovered&&enemyCovered);
      const lefts=ranked[0].filter(p=>p.lane===lane).slice(0,count),rights=ranked[1].filter(p=>p.lane===lane).slice(0,count);
      return {lane,i,locked,enemyCovered,allyCovered,lefts,rights};
    });
    // Keep the two zero lines and the centre of the ring fixed while the draft changes.
    const layouts=(scale:number)=>list.map(row=>placeBalls(row.locked?[]:[...row.lefts,...row.rights],row.i,cx,space,half,compact,scale));
    let scale=1, drawn=layouts(scale);
    while(scale>.65 && drawn.some(item=>item.extent>rowSize-12)) {
      scale-=.04; drawn=layouts(scale);
    }
    let top=axisStart+31;
    return list.map((row,i)=>{
      const shaped=drawn[i], height=Math.max(rowSize,Math.ceil(shaped.extent)+12);
      const offset=(height-4)/2;
      const result={...row,top,height,offset,beads:shaped.beads.map(b=>({...b,y:top+offset+b.y-shaped.center}))};
      top+=height;
      return result;
    });
  },[ranked,recommendations,cx,space,half,compact,count,axisStart,rowSize]);
  const complete=ally.length===5&&enemy.length===5;
  const rowHeight=rows.at(-1)!.top+rows.at(-1)!.height;
  // 选满时保持圆心不变，两侧沿用五行分路布局。
  const pickLayout=useRef<{width:number;height:number}|null>(null);
  useLayoutEffect(()=>{
    if(!complete) pickLayout.current={width,height:rowHeight};
  },[complete,width,rowHeight]);
  const height=complete && pickLayout.current?.width===width ? pickLayout.current.height : rowHeight;
  const orbitTop=stacked?2:Math.round((31+height-4-diameter)/2);
  const wingCenter=(side:number)=>cx+side*(space+half/2);
  const innerLeft=cx-space,innerRight=cx+space;
  const beads=rows.flatMap(row=>row.beads);
  const topSlots=(['ally','enemy'] as const).map(zone=>({zone,slots:draftSlots(draft,zone,banLimit,roster)}));
  function clear(){setHover(null);setTip(null);}
  useLayoutEffect(()=>{
    if(!hover||!root.current){setArcs([]);return;}
    const node=root.current, bounds=node.getBoundingClientRect();
    const source=node.querySelector('[data-bead-key="'+hover.key+'"]')?.getBoundingClientRect();
    if(!source){setArcs([]);return;}
    const x=source.x+source.width/2-bounds.x,y=source.y+source.height/2-bounds.y;
    const records:{evidence:CandidateRelation['threat']['evidence'];zone:Zone;color:string;kind:Arc['kind']}[]=[];
    if(hover.side==='threat')records.push({evidence:hover.relation.threat.evidence,zone:'ally',color:threatColor,kind:'threat'});
    if(hover.side==='pick')records.push(
      {evidence:hover.relation.synergy.evidence,zone:'ally',color:synergyColor,kind:'synergy'},
      {evidence:hover.relation.counter.evidence,zone:'enemy',color:gold,kind:'counter'},
    );
    const links:Arc[]=records.flatMap(record=>record.evidence.filter(p=>p.effect>0).flatMap(p=>{
      const slot=node.querySelector('.core-slot[data-zone="'+record.zone+'"][data-hero-id="'+p.anchor+'"] .core-slot-circle')?.getBoundingClientRect();
      if(!slot)return [];
      const tx=slot.x+slot.width/2-bounds.x,ty=slot.y+slot.height/2-bounds.y,mid=(x+tx)/2;
      return [{key:record.kind+'-'+p.anchor,d:'M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+ty+' '+tx+' '+ty,color:record.color,kind:record.kind}];
    }));
    const other=node.querySelector<SVGGElement>('.balance-bead[data-hero-id="'+hover.hero.id+'"][data-side="'+(hover.side==='threat'?'pick':'threat')+'"]')?.getBoundingClientRect();
    if(other){
      const tx=other.x+other.width/2-bounds.x,ty=other.y+other.height/2-bounds.y;
      links.push({key:'dual-'+hover.hero.id,d:'M'+x+' '+y+'L'+tx+' '+ty,color:'#8293aa',kind:'dual'});
    }
    setArcs(links);
  },[hover,width,draft]);
  useLayoutEffect(()=>{
    if(complete) {cancel();setMenu(null);}
  },[complete]);
  const show=(bead:Bead,e:{clientX:number;clientY:number})=>{
    if(gesture.current?.moved)return;
    setHover(bead);
    const rel=bead.relation;
    const reading=(metric:CandidateRelation['threat'])=>metric.coverage==='waiting'?'待选':pp(metric.value);
    const line=bead.side==='threat'?'威胁 '+reading(rel.threat)+' · '+rel.threat.evidence.length+'/'+rel.threat.expected+' 组':bead.prior?'先抢 · 胜率 '+(bead.hero.win*100).toFixed(2)+'%':!ally.length?'反制 '+reading(rel.counter):'适配 '+reading(rel.synergy)+' · 反制 '+reading(rel.counter);
    const dualLine='双重角色：适配/反制 '+pp(bead.pickStrength)+' / 威胁 −'+(rel.red*100).toFixed(1)+' pp';
    setTip({x:e.clientX,y:e.clientY,title:bead.hero.name+' · '+(bead.fitLane?bead.fitLane+' / 补'+bead.lane:bead.lane),lines:bead.dual?[line,dualLine]:[line]});
  };
  function openMenu(bead:Candidate,x:number,y:number){
    clear();onInspect(bead.hero.id);
    setMenu({bead,x:Math.max(5,Math.min(window.innerWidth-190,x-65)),y:Math.max(6,Math.min(window.innerHeight-166,y+14))});
  }
  function targetAt(x:number,y:number):Zone|null{
    const target=document.elementFromPoint(x,y)?.closest('[data-drop-zone],[data-wheel-zone]');
    const zone=target?.getAttribute('data-drop-zone')??target?.getAttribute('data-wheel-zone');
    return zone==='ally'||zone==='enemy'||zone==='ban'?zone:null;
  }
  function begin(e:ReactPointerEvent<SVGGElement>,bead:Candidate){
    if(e.button!==0)return;
    setMenu(null);gesture.current={bead,x:e.clientX,y:e.clientY,moved:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveGesture(e:ReactPointerEvent<SVGGElement>,bead:Candidate){
    if(!gesture.current)return false;
    if(Math.hypot(e.clientX-gesture.current.x,e.clientY-gesture.current.y)>6)gesture.current.moved=true;
    if(gesture.current.moved){clear();setDragZone(targetAt(e.clientX,e.clientY));setDragPoint({hero:bead.hero,x:e.clientX,y:e.clientY});}
    return gesture.current.moved;
  }
  function move(e:ReactPointerEvent<SVGGElement>,bead:Bead){
    if(!gesture.current){show(bead,e);return;}
    moveGesture(e,bead);
  }
  function cancel(){gesture.current=null;setDragZone(null);setDragPoint(null);clear();}
  function flowSlots(zone:Zone){
    return draftSlots(draft,zone,banLimit,roster).map((id,slot)=>({id,hero:id===null?null:roster.get(id)??null,slot,lane:zone==='ban'?undefined:lanes[slot],banSide:zone==='ban'?mapSide(banSides[slot],red):undefined,disabled:ordered&&(id!==null||!allowedSlot(draft,zone,slot,red))}));
  }
  const wheelR=diameter/2-5, wheelY=orbitTop+diameter/2;
  const slots={ally:flowSlots('ally'),enemy:flowSlots('enemy'),ban:ordered?flowSlots('ban'):[]};
  const anchors=coreAnchors(slots,cx,wheelY,wheelR);
  function end(e:ReactPointerEvent<SVGGElement>){
    const g=gesture.current;gesture.current=null;setDragZone(null);setDragPoint(null);
    if(!g)return;
    if(g.moved){const target=targetAt(e.clientX,e.clientY);if(target)onDrop(g.bead.hero.id,target);}
    else openMenu(g.bead,e.clientX,e.clientY);
  }
  function emptyLabel(side:'threat'|'pick'){
    if((side==='threat'?enemy:ally).length>=lanes.length)return side==='threat'?'敌方已选满':'我方已选满';
    if(side==='threat')return ally.length?'暂无正向威胁':'待我方选人';
    if(!ally.length&&enemy.length)return '暂无明显反制';
    return ally.length?'暂无正向适配':'暂无先抢数据';
  }
  function coveredFrame(zone:'ally'|'enemy'){
    const w=Math.min(140,half+8),x=wingCenter(zone==='ally'?-1:1)-w/2;
    return {x,w,avatarX:x+15};
  }
  function renderCovered(hero:Hero,zone:'ally'|'enemy',row:typeof rows[number]){
    const {x,w,avatarX}=coveredFrame(zone),cy=row.top+row.offset;
    const swapSlot=topSlots.find(s=>s.zone===zone)!.slots.indexOf(hero.id);
    const color=zone==='ally'?synergyColor:threatColor;
    return <g className="balance-locked-hero" data-zone={zone} data-hero-id={hero.id} role="button" tabIndex={ordered?-1:0} aria-disabled={ordered}
      aria-label={zoneNames[zone]+row.lane+'已选 '+hero.name+'，替换'}
      onClick={()=>{if(!ordered&&swapSlot>=0)onSlot(zone,swapSlot);}} onKeyDown={e=>{if(!ordered&&(e.key==='Enter'||e.key===' ')&&swapSlot>=0){e.preventDefault();onSlot(zone,swapSlot);}}}>
      <rect x={x} y={cy-14} width={w} height="28" rx="2" fill="#111d2c" stroke="#35465d"/>
      <image href={heroPortrait(hero.id)} x={avatarX-10} y={cy-10} width="20" height="20" clipPath={'url(#'+uid+'covered'+row.i+zone+')'}/>
      <circle cx={avatarX} cy={cy} r="10.8" stroke={color} fill="none"/>
      <text x={x+30} y={cy-1} className="balance-locked-name">{shortName(hero.name)}</text>
      <text x={x+30} y={cy+10} className="balance-covered-label">{zoneNames[zone]}已选</text>
    </g>;
  }
  function renderBead(b:Bead){
    const c=b.side==='threat'?threatColor:synergyColor;
    const counter=b.relation.counterMarked&&b.side==='pick';
    const missing=
      b.side==='threat'?b.relation.threat.missing.length:b.relation.synergy.missing.length+b.relation.counter.missing.length;
    const selected=focused===b.hero.id||hover?.hero.id===b.hero.id;
    return <g key={b.key} role="button" tabIndex={0} data-bead-key={b.key} data-hero-id={b.hero.id} data-side={b.side} data-strength={b.strength} data-highlighted={selected} data-counter={counter} data-dual={b.dual} data-gap={missing>0} className="balance-bead" aria-label={b.hero.name+' '+(b.side==='pick'?'适配':'威胁')+' '+pp(b.strength)}
      onPointerEnter={e=>show(b,e)} onPointerMove={e=>move(e,b)} onPointerLeave={()=>{if(!gesture.current)clear();}} onPointerDown={e=>begin(e,b)} onPointerUp={end} onPointerCancel={cancel}
      onFocus={e=>{const rect=e.currentTarget.getBoundingClientRect();show(b,{clientX:rect.x,clientY:rect.y});}} onBlur={clear}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();openMenu(b,rect.x+rect.width/2,rect.y+rect.height/2);}}}>
      <circle cx={b.x} cy={b.y} r={b.r+3.4} fill="none" stroke={counter?gold:c} strokeOpacity={counter?1:.18} strokeWidth={counter?1.5:1}/>
      <circle cx={b.x} cy={b.y} r={b.r} fill="#111d2c" stroke={c} strokeWidth="1.7" strokeDasharray={missing>0?'2 2':undefined}/>
      <image href={heroPortrait(b.hero.id)} x={b.x-b.r+1.5} y={b.y-b.r+1.5} width={(b.r-1.5)*2} height={(b.r-1.5)*2} clipPath={'url(#'+uid+b.key+')'} pointerEvents="none"/>
      <circle cx={b.x} cy={b.y} r={b.r+3} fill="transparent"/>
    </g>;
  }
  return <div className="draft-balance" ref={root} data-compact={compact} onPointerDown={e=>{if(!(e.target as Element).closest('.balance-menu,.balance-bead'))setMenu(null);}}>
    <div className="balance-head">
      <div className="balance-title"><h3>禁选阵营</h3><span>{ordered?'BP 手顺':'自由模式'}</span></div>
    </div>
    <div className="balance-chart-heading" style={stacked?undefined:{gridTemplateColumns:'1fr '+(2*space)+'px 1fr',textAlign:'center'}}><span style={{color:draftInks.synergy}}>{ally.length===lanes.length?'我方阵容':ally.length?'适配 / 反制':enemy.length?'反制候选':'先抢 · 胜率偏差'}</span><span className="balance-scale-caption">胜率偏差 · {heightCeiling*100} pp 封顶</span><span style={{color:draftInks.threat}}>{enemy.length===lanes.length?'敌方阵容':'潜在威胁'}</span></div>
    <div ref={plot} className="balance-plot">
      <svg viewBox={'0 0 '+width+' '+height} width="100%" role="group" aria-label="单分路禁选与英雄关系" className="balance-svg">
        <defs>{beads.map(b=><clipPath key={b.key} id={uid+b.key}><circle cx={b.x} cy={b.y} r={b.r-1.5}/></clipPath>)}
          {rows.flatMap(row=>(['enemy','ally'] as const).filter(zone=>zone==='enemy'?row.enemyCovered:row.allyCovered).map(zone=><clipPath key={row.i+zone} id={uid+'covered'+row.i+zone}><circle cx={coveredFrame(zone).avatarX} cy={row.top+row.offset} r="10"/></clipPath>))}
        </defs>
        {[-1,1].map(side=>(half<155?[0,1,5]:[0,1,3,5]).map(t=>{
          const x=cx+side*(space+half*relationLift(t/100));
          return <g key={side+'_'+t}><path d={'M'+x+' '+(axisStart+21)+'V'+(height-4)} className={t===0?'balance-zero':'balance-gridline'}/><text x={x} y={axisStart+15} className="balance-tick" textAnchor="middle">{t===0?'0':(side===-1?'+':'−')+t}</text></g>;
        }))}
        {rows.map(row=>{
          const cy=row.top+row.offset;
          return <g key={row.lane} className="balance-lane" data-lane={row.lane} data-locked={row.locked} data-ally-covered={!!row.allyCovered} data-enemy-covered={!!row.enemyCovered}>
            {[-1,1].map(side=>{
              const from=side<0?1:innerRight,zero=side<0?innerLeft:innerRight;
              const nameX=zero+side*9;
              return <g key={side}>
                <rect x={from} y={row.top} width={innerLeft-1} height={row.height-4} rx="4" fill={row.i%2?'#132033':'#111d2c'} fillOpacity=".78" stroke="var(--line)" strokeOpacity=".95"/>
                <path d={'M'+zero+' '+row.top+'V'+(row.top+row.height-4)} className="balance-zero"/>
                <text x={nameX} y={row.top+17} className="balance-lane-name" textAnchor={side<0?'end':'start'}>{row.lane}</text>
              </g>;
            })}
            {row.allyCovered?renderCovered(row.allyCovered,'ally',row):!row.lefts.length&&<text x={wingCenter(-1)} y={cy+4} textAnchor="middle" className="balance-empty">{emptyLabel('pick')}</text>}
            {row.enemyCovered?renderCovered(row.enemyCovered,'enemy',row):!row.rights.length&&<text x={wingCenter(1)} y={cy+4} textAnchor="middle" className="balance-empty">{emptyLabel('threat')}</text>}
            {row.beads.map(b=><path key={b.key} d={'M'+(b.side==='pick'?innerLeft:innerRight)+' '+b.y+'H'+b.x} stroke={b.side==='threat'?threatColor:synergyColor} strokeOpacity=".31" strokeWidth="1" pointerEvents="none"/>)}
            {row.beads.map(renderBead)}
          </g>;
        })}
        <DraftCoreWheel data={data} uid={uid} cx={cx} cy={wheelY} radius={wheelR} anchors={anchors}
          focused={focused} dragZone={dragZone}
          highlighted={a=>a.id!==null&&arcs.some(link=>link.key.endsWith('-'+a.id))}
          onHover={(a,point)=>{if(a.hero&&!gesture.current)setTip({...point,title:a.hero.name,lines:[zoneNames[a.zone]+(a.lane?' · '+a.lane:'')]});}}
          onClear={clear} onSlot={onSlot}/>
      </svg>
    </div>
    <div className="balance-legend"><LinkLegend/><span><i style={{background:synergyColor}}/>适配</span><span><i className="counter-key"/>反制</span><span><i style={{background:threatColor}}/>威胁</span><span><i className="gap-key"/>覆盖不足</span><span>头像大小 · 出场率</span></div>
    {!!arcs.length&&<svg className="balance-arcs" aria-hidden="true">{arcs.map(a=><path key={a.key} className={'balance-arc '+a.kind} data-kind={a.kind} d={a.d} stroke={a.color} fill="none" strokeWidth={a.kind==='dual'?1:1.5} strokeDasharray={a.kind==='dual'?'3 6':undefined} strokeOpacity={a.kind==='dual'?.42:.65}/>)}</svg>}
    {dragPoint&&<div className="balance-drag-ghost" style={{left:dragPoint.x,top:dragPoint.y}}><img src={heroPortrait(dragPoint.hero.id)} alt=""/></div>}
    {menu&&<div className="balance-menu" role="dialog" aria-label={menu.bead.hero.name+' 禁选操作'} style={{left:menu.x,top:menu.y}}>
      <header><img src={heroPortrait(menu.bead.hero.id)} alt=""/><b>{menu.bead.hero.name}</b><button type="button" aria-label="关闭操作" onClick={()=>setMenu(null)}><Icon name="close" size={14}/></button></header>
      {(['ally','enemy','ban'] as const).map(zone=>{
        const problem=moveProblem(draft,menu.bead.hero.id,zone,banLimit,ordered,red);
        return <button key={zone} type="button" data-action={zone} title={problem??undefined} disabled={!!problem} onClick={()=>{if(onDrop(menu.bead.hero.id,zone))setMenu(null);}}>{zone==='ban'?'禁用':'加入'+zoneNames[zone]}</button>;
      })}
    </div>}
    <Tooltip tip={menu?null:tip}/>
  </div>;
}





