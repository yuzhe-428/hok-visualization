import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { heroPortrait } from '../data.ts';
import { measures, type CombatRow } from '../domain/lineup-combat.ts';
import {
  blendRotation, metricViewRotation, compareRotation, crystalSlots, initialCrystalRotation, interpolateCrystalValues,
  layoutCrystalCallouts, layoutCrystals, projectCrystal, spaceHeight, spaceWidth,
  turnCrystal, type CrystalLayout, type CrystalPlacement, type Quaternion,
} from '../domain/capacity-space.ts';
import { SharedCrystals, crystalDimensions as dimensions, type CrystalModel } from './CapacityCrystal.tsx';
import { Icon } from './ui.tsx';
import '../styles/capacity-space.css';

const dragThreshold = 5;
const percentileText = (value: number) => (value * 100).toFixed(1) + '%';
const heroName = (row: CombatRow) => row.hero.name.replace(/^元流之子\((.+)\)$/, '元流·$1');
const ease = (t: number) => t * t * (3 - 2 * t);

const stageHeight = 540;
const centerScale = 2.48, cornerScale = .70;
const seats: CrystalPlacement[] = [
  { point: [300,270], scale: centerScale },
  { point: [72,67], scale: cornerScale }, { point: [528,67], scale: cornerScale },
  { point: [72,473], scale: cornerScale }, { point: [528,473], scale: cornerScale },
];

// order[0] 指向中央英雄，后面依次是左上、右上、左下、右下。
function swapCenter(order: number[], slot: number) {
  const where = order.indexOf(slot);
  if (where <= 0) return order;
  const next = [...order];
  [next[0], next[where]] = [slot, order[0]];
  return next;
}

function useCrystalLayout(rows: CombatRow[], order: number[], layout: CrystalLayout, motion: boolean) {
  const values = useMemo(() => {
    const bySlot = Array.from({ length: crystalSlots }, () => measures.map<number | null>(() => null));
    for (const row of rows) bySlot[row.slot] = row.cells.map(cell => cell.percentile);
    return bySlot;
  }, [rows]);
  const target = useMemo(() => ({
    placements: layout === 'shared' ? layoutCrystals(null,'shared') :
      Array.from({length: crystalSlots}, (_, i) => seats[order.indexOf(i)]),
    values, center: order[0], separation: layout === 'shared' ? 0 : 1,
    labels: layout === 'shared' ? 0 : 1,
  }), [values, order, layout]);
  const [frame, setFrame] = useState(target);
  const current = useRef(target);
  useLayoutEffect(() => {
    const start = current.current;
    if (start === target) return;
    if (!motion) { current.current = target; setFrame(target); return; }
    const split = target.separation !== start.separation;
    const exchange = !split && target.separation === 1 && start.center !== target.center;
    const started = performance.now();
    const duration = split ? 585 : exchange ? 540 : 295;
    let request = 0;
    const animate = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - started) / duration));
      const s = ease(t);
      const next = t === 1 ? target : {
        placements: start.placements.map<CrystalPlacement>(({point:[x,y], scale},slot)=>{
          const {point:[endX,endY],scale:endScale} = target.placements[slot];
          const dx = endX-x, dy = endY-y, distance = Math.hypot(dx,dy);
          // 交换时，两张图沿相反的弧线错开，退回角落的先缩小。
          const bend = exchange && distance > 1 ? Math.min(81, distance*.29)*Math.sin(Math.PI*s)/distance : 0;
          const resize = scale > endScale ? 1 - (1-t)**3 : t**3;
          return {
            point: [x+dx*s-dy*bend, y+dy*s+dx*bend],
            scale: scale + (endScale-scale)*resize,
          };
        }),
        values: start.values === target.values ? target.values : target.values.map((v,i) =>
          interpolateCrystalValues(start.values[i],v,s)),
        center:target.center,
        separation:start.separation+(target.separation-start.separation)*s,
        labels: target.separation === 0 ? start.labels * (1-Math.min(1, t*5)) :
          exchange || split ? ease(Math.max(0, (t-.68)/.32)) : s,
      };
      current.current=next;
      setFrame(next);
      if (t<1) request=requestAnimationFrame(animate);
    };
    request=requestAnimationFrame(animate);
    return ()=>cancelAnimationFrame(request);
  },[target,motion]);
  return frame;
}

function useCrystalRotations(motion: boolean) {
  const [rotations, setRotations] = useState<Quaternion[]>(() => Array(crystalSlots + 1).fill(initialCrystalRotation));
  // 只在画面停稳时更新标签使用的朝向，避免旋转过程中反复排序。
  const [settledRotation, setSettledRotation] = useState<Quaternion>(initialCrystalRotation);
  const shown = useRef(rotations);
  const target = useRef(rotations);
  const request = useRef(0);
  const lastTime = useRef(0);
  const steering = useRef<{ start: number; from: Quaternion[] } | null>(null);
  const show = (next: Quaternion[]) => {
    shown.current = next;
    setRotations(next);
    if (next[crystalSlots] === target.current[crystalSlots]) setSettledRotation(next[crystalSlots]);
  };

  useLayoutEffect(() => {
    if (!motion) steering.current = null;
    if (!motion && shown.current !== target.current) show(target.current);
    return () => {
      cancelAnimationFrame(request.current);
      request.current = 0;
    };
  }, [motion]);

  const animate = (now: number) => {
    const travel = steering.current;
    if (travel) {
      const t = Math.max(0, Math.min(1, (now - travel.start) / 470));
      if (t < 1) {
        show(travel.from.map((q, i) => blendRotation(q, target.current[i], ease(t))));
        request.current = requestAnimationFrame(animate);
      } else {
        steering.current = null;
        show(target.current);
        request.current = 0;
      }
      return;
    }
    const blend = 1 - Math.exp(-Math.min(40, now - lastTime.current) / 38);
    lastTime.current = now;
    const next = shown.current.map((rotation, i) => {
      const finish = target.current[i];
      const cosine = Math.abs(rotation.reduce((dot, value, axis) => dot + value * finish[axis], 0));
      return cosine > .999999 ? finish : blendRotation(rotation, finish, blend);
    });
    show(next);
    request.current = next.some((value, i) => value !== target.current[i]) ? requestAnimationFrame(animate) : 0;
  };

  function aim(next: Quaternion[]) {
    target.current = next;
    if (!motion) show(next);
    else if (!request.current) {
      lastTime.current = performance.now();
      request.current = requestAnimationFrame(animate);
    }
  }

  return {
    rotations, settledRotation,
    align: (axis: number, anchor: number) => {
      const pose = metricViewRotation(shown.current[anchor], axis);
      const goal = Array<Quaternion>(crystalSlots + 1).fill(pose);
      steering.current = motion ? { start: performance.now(), from: shown.current } : null;
      aim(goal);
    },
    rotate: (slot: number, dx: number, dy: number) => {
      const reference = steering.current ? shown.current : target.current;
      steering.current = null;
      aim(reference.map((rotation, i) => i === slot ? turnCrystal(rotation, dx, dy) : rotation));
    },
    reset: (pose = initialCrystalRotation) => {
      steering.current = null;
      aim(Array<Quaternion>(crystalSlots + 1).fill(pose));
    },
  };
}

function AxisHandles({ models, shared, active, onCompare }: {
  models: CrystalModel[]; shared: boolean; active: number | null;
  onCompare: (axis: number) => void;
}) {
  const visible = shared ? models.slice(0, 1) : models;
  const keyAction = (event: React.KeyboardEvent<SVGGElement>, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) onCompare(index);
    }
  };
  return <g className="crystal-handles">
    {visible.map(({ row, mesh, placement: { point, scale } }, n) =>
      mesh.axisTips.map(([x, y], i) => {
        const name = measures[i][1];
        const label = '转到' + name + '视角';
        return <g key={row.slot + '-' + i} className="capacity-axis-pick"
          data-axis-pick={i} data-metric={measures[i][0]} data-active={active === i}
          data-slot={shared ? undefined : row.slot} role="button" tabIndex={n === 0 ? 0 : -1}
          aria-label={label} transform={`translate(${point[0] + x * scale},${point[1] - y * scale})`}
          onClick={e => { if (e.detail === 0) onCompare(i); }}
          onKeyDown={e => keyAction(e, i)}>
          <title>{label}</title>
          <circle className="axis-hit" r={shared ? 15 : 9} fill="transparent"/>
          <circle className="capacity-axis-end" r={shared ? 5.6 : 3.5}/>
        </g>;
      }))}
  </g>;
}

type Drag = {
  axis: number | null;
  slot: number | null; rotationIndex: number | null; pointer: number; x: number; y: number; moved: boolean;
};

export function CapacitySpace({ rows, focus, linked, onPick, motion }: {
  rows: CombatRow[]; focus: number | null; linked: number | null;
  onPick: (slot: number | null) => void; motion: boolean;
}) {
  const id = useId().replace(/[^a-z0-9-]/gi, '');
  const [layout, setLayout] = useState<CrystalLayout>('shared');
  const [dimension, setDimension] = useState<number | null>(null);
  const [order,setOrder] = useState([0,1,2,3,4]);
  useLayoutEffect(()=>{
    if(layout==='apart' && focus!==null) setOrder(old=>swapCenter(old,focus));
  },[layout,focus]);
  const frame=useCrystalLayout(rows,order,layout,motion);
  const { rotations, settledRotation, rotate, reset, align } = useCrystalRotations(motion);
  const [dragPose, setDragPose] = useState<Quaternion | null>(null);
  const drag = useRef<Drag | null>(null);

  const models = useMemo<CrystalModel[]>(() => rows.map(row => {
    const { slot } = row;
    const rotation = rotations[crystalSlots];
    return { row, placement: frame.placements[slot], mesh: projectCrystal(frame.values[slot], rotation) };
  }), [rows, frame, rotations]);
  const selected = rows.find(row => row.slot === focus);
  const focusedModel = models.find(({ row }) => row.slot === focus);
  const annotation = focusedModel ?? models[0];
  const callouts = annotation ? layoutCrystalCallouts(
    annotation.mesh, annotation.placement, 'shared', Boolean(selected),
  ) : [];
  const values = dimension === null ? [] : rows.flatMap(row => row.cells[dimension].percentile ?? []);
  const best = values.length ? Math.max(...values) : null;
  const leaders = dimension === null || best === null ? [] : rows.filter(row => row.cells[dimension].percentile === best);

  function aimAtAxis(axis: number) {
    setDimension(axis);
    align(axis, crystalSlots);
  }

  function grab(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const element = event.target as Element;
    const hit = element.closest('[data-slot]')?.getAttribute('data-slot');
    const slot = hit == null ? null : Number(hit);
    const pick = element.closest('[data-axis-pick]');
    const axis = pick ? Number(pick.getAttribute('data-axis-pick')) : null;
    const rotationIndex = element.closest('.capacity-shared') || pick ? crystalSlots : slot;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { slot, rotationIndex, axis, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const held = drag.current;
    if (!held || held.pointer !== event.pointerId) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (!held.moved && Math.hypot(dx, dy) < dragThreshold) return;
    if (!held.moved && layout === 'apart' && held.rotationIndex !== null) {
      setDragPose(settledRotation);
    }
    held.moved = true;
    held.x = event.clientX;
    held.y = event.clientY;
    if (held.rotationIndex !== null) rotate(held.rotationIndex, dx, dy);
  }

  function release(event: PointerEvent<SVGSVGElement>) {
    const held = drag.current;
    if (!held || held.pointer !== event.pointerId) return;
    drag.current = null;
    if (held.moved) {
      setDragPose(null);
      return;
    }
    if (held.axis !== null) aimAtAxis(held.axis);
    else if (layout === 'shared') onPick(held.slot);
  }

  function cancel(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.pointer === event.pointerId) {
      drag.current = null;
      setDragPose(null);
    }
  }

  function switchLayout() {
    drag.current = null;
    setDragPose(null);
    if (layout === 'shared') {
      const slot=focus ?? order[0];
      setOrder(old=>swapCenter(old,slot));
      if (rotations[crystalSlots] === initialCrystalRotation && dimension === null) reset(compareRotation);
      setLayout('apart');
    } else {
      if (rotations[crystalSlots] === compareRotation) reset();
      onPick(null);
      setLayout('shared');
    }
  }

  const centerModel = models.find(model=>model.row.slot===order[0]) ?? models[0];
  if ((layout === 'apart' || frame.separation>0) && centerModel) {
    const {row,mesh,placement} = centerModel;
    const labelPose = dragPose ?? settledRotation;
    const moving = dragPose !== null || labelPose !== rotations[crystalSlots];
    const labelMesh = moving ? projectCrystal([], labelPose) : mesh;
    const labels = layoutCrystalCallouts(labelMesh, placement, 'solo', false);
    const activeLabel = moving ? null : labels.find(label => label.axis === dimension);
    const selectMetric = (axis: number) => {
      setDimension(current => current === axis ? null : axis);
    };
    const activate = (slot: number) => {
      if (layout!=='apart') return;
      setOrder(old=>swapCenter(old,slot));
      onPick(slot);
    };
    const cornerModels=order.slice(1).flatMap(slot=>models.find(m=>m.row.slot===slot)??[]);
    const reveal = frame.center === order[0] ? frame.labels : 0;
    const opening = layout==='apart';
    return <div className="capacity-space solo-space corner-space" style={{'--solo-ink':row.color} as CSSProperties}>
      <div className="solo-tools">
        <div className="solo-heading">
          <img alt="" src={heroPortrait(row.hero.id)}/>
          <div><strong>{heroName(row)}</strong><span>{row.lane}</span></div>
        </div>
        <div className="capacity-controls">
          <button className="capacity-action capacity-layout-toggle" type="button" onClick={switchLayout}>
            <Icon name={opening?'ring':'focus'} size={14}/>{opening?'叠合比较':'弹开比较'}
          </button>
          <button className="capacity-action" type="button" onClick={()=>{setDimension(null); reset(compareRotation);}}><Icon name="reset" size={14}/>重置视角</button>
        </div>
      </div>
      <div className="corner-wrap">
        <div className="capacity-view solo-view corner-view" data-layout="apart"
          style={{aspectRatio:spaceWidth+' / '+stageHeight,'--shared-opacity':1} as CSSProperties}>
          <svg className="capacity-scene" viewBox={`0 0 ${spaceWidth} ${stageHeight}`} role="group"
            aria-label={row.hero.name+'的六项同分路百分位'} onPointerDown={grab} onPointerMove={move}
            onPointerUp={release} onPointerCancel={cancel} onLostPointerCapture={cancel}>
            {[...cornerModels,centerModel].map(model=>{
              const {row:hero, placement:{point,scale}} = model;
              const main = hero.slot===row.slot;
              const full = Math.min(1,Math.max(0,(scale-cornerScale)/(centerScale-cornerScale)));
              return <g key={hero.slot} className={main?'corner-main':'corner-mini'} data-slot={hero.slot}
                data-hero={hero.hero.id} style={{'--ink':hero.color,'--depth':full} as CSSProperties}>
                <SharedCrystals models={[model]} dimension={dimension} focus={hero.slot} linked={null} uid={id+'-c'+hero.slot}/>
                {!main && <g transform={`translate(${point[0]} ${point[1]}) scale(${scale})`}
                  opacity={1-full} className="mini-axes">
                  <circle className="mini-rim" r="60"/>
                  {model.mesh.axisTips.map(([x,y],i)=><circle key={i} cx={x} cy={-y} r="2.8" data-active={dimension===i}/>)}
                </g>}
              </g>;
            })}
            <g className="capacity-callout-lines" opacity={reveal} pointerEvents="none" aria-hidden="true">
              {activeLabel?.vertex && <g key={activeLabel.axis} data-active="true">
                <path d={`M${activeLabel.vertex.join(' ')} L${activeLabel.point[0] + (activeLabel.side === 'left' ? 13 : -13)} ${activeLabel.point[1]} H${activeLabel.point[0]}`}/>
              </g>}
            </g>
            {reveal>.5 && <AxisHandles models={[centerModel]} shared active={dimension} onCompare={aimAtAxis}/>}
          </svg>
          {labels.map(({axis,side,point:[x,y]}) => {
            const c=row.cells[axis];
            const value=c.percentile==null?'—':percentileText(c.percentile);
            return <button key={c.key} type="button" className="capacity-metric-label solo-label"
              data-side={side} data-metric={c.key} data-active={dimension===axis} aria-pressed={dimension===axis}
              aria-label={c.label+' '+value} title={c.label+' '+c.display} disabled={reveal<.5}
              onClick={()=>selectMetric(axis)} style={{left:x/spaceWidth*100+'%',top:y/stageHeight*100+'%',opacity:reveal}}>
              <span>{c.label}</span><strong>{value}</strong>
            </button>;
          })}
          {cornerModels.map(({row:hero},i)=>{
            const place=seats[i+1];
            const left=i%2===0;
            const v=dimension===null?null:hero.cells[dimension].percentile;
            const still=frame.placements[hero.slot]===place || Math.hypot(
              frame.placements[hero.slot].point[0]-place.point[0],frame.placements[hero.slot].point[1]-place.point[1])<.5;
            return <button key={hero.slot} type="button" className="corner-pick"
              data-slot={hero.slot} data-corner={i} data-side={left?'left':'right'}
              aria-label={'切换到'+hero.hero.name} title={hero.hero.name+' · '+hero.lane}
              disabled={!opening || (!still && reveal<.5)}
              style={{'--ink':hero.color,top:place.point[1]/stageHeight*100+'%',opacity:still?1:reveal} as CSSProperties}
              onClick={()=>activate(hero.slot)}>
              <span className="corner-hit"/>
              <span className="corner-tag">
                <img src={heroPortrait(hero.hero.id)} alt="" draggable={false}/>
                <span className="corner-caption">
                  <b>{heroName(hero)}</b>
                  {dimension!==null&&<strong>{v==null?'—':percentileText(v)}</strong>}
                </span>
              </span>
            </button>;
          })}
        </div>
      </div>
      <div className="capacity-reading"><span>同分路百分位 · 0–100</span>
        {dimension!==null&&<span className="capacity-leader" role="status">
          {measures[dimension][1]} {best===null?'暂无数据':`最高 · ${leaders.map(heroName).join('、')} ${percentileText(best)}`}
        </span>}
      </div>
    </div>;
  }

  const portraits = models.map(({ row }) => {
    const value = dimension === null ? null : row.cells[dimension].percentile;
    const missing = row.cells.filter(cell => cell.percentile === null).length;
    const peak = dimension === null ? row.cells.reduce<CombatRow['cells'][number] | null>(
      (highest, cell) => (cell.percentile ?? -1) > (highest?.percentile ?? -1) ? cell : highest, null,
    ) : null;
    return <button key={row.slot} className="capacity-hero" type="button" data-linked={linked === row.slot}
      aria-pressed={focus === row.slot} aria-label={'聚焦' + row.hero.name}
      title={missing ? row.hero.name + ' · 缺 ' + missing + ' 项' : row.hero.name}
      data-lead={dimension !== null && best !== null && value === best}
      style={{
        '--hero-ink': row.color,
      } as CSSProperties} onClick={() => onPick(focus === row.slot ? null : row.slot)}>
      <img alt="" src={heroPortrait(row.hero.id)} draggable={false}/>
      <span className="capacity-hero-copy">
        <span>{heroName(row)}</span>
        {peak?.percentile != null && <small className="capacity-peak">
          <span>{peak.label}</span><b>{percentileText(peak.percentile)}</b>
        </small>}
        {dimension !== null && <small className="capacity-percentile">{value === null ? '缺数据' : percentileText(value)}</small>}
        {dimension === null && missing > 0 && <small className="capacity-coverage">缺{missing}项</small>}
      </span>
    </button>;
  });

  return <div className="capacity-space">
    <div className="capacity-toolbar">
      <div className="capacity-dimensions" role="group" aria-label="能力维度">
        {measures.map(([key, label], i) => <button type="button" key={key} aria-pressed={dimension === i}
          title={dimensions[i].detail} onClick={() => setDimension(current => current === i ? null : i)}>
          {label}
        </button>)}
      </div>
      <div className="capacity-controls">
        {selected && <button className="capacity-action capacity-return" type="button" onClick={() => onPick(null)}>
          返回阵容
        </button>}
        <button className="capacity-action capacity-layout-toggle" type="button" onClick={switchLayout}>
          <Icon name={layout === 'shared' ? 'focus' : 'ring'} size={14}/>
          {layout === 'shared' ? '弹开比较' : '叠合比较'}
        </button>
        <button className="capacity-action" type="button" onClick={()=>reset()}><Icon name="reset" size={14}/>重置视角</button>
      </div>
    </div>
    <div className="capacity-view" data-layout={layout}
      style={{ aspectRatio: spaceWidth + ' / ' + spaceHeight, '--shared-opacity': 1 - frame.separation } as CSSProperties}>
      <svg className="capacity-scene" viewBox={`0 0 ${spaceWidth} ${spaceHeight}`}
        role="group" aria-label="带旋转坐标轴的六维百分位三维晶体"
        onPointerDown={grab} onPointerMove={move} onPointerUp={release} onPointerCancel={cancel} onLostPointerCapture={cancel}>
        <SharedCrystals models={models} dimension={dimension} focus={focus} linked={linked} uid={id}/>
        <g className="capacity-callout-lines" pointerEvents="none" aria-hidden="true">
          {callouts.map(({ axis, point: [x, y], side, vertex }) => vertex && <g key={axis} data-active={axis === dimension}>
            <path d={`M${vertex.join(' ')} L${x + (side === 'left' ? 12 : -12)} ${y} H${x}`}/>
            {selected && axis !== dimension && <circle cx={vertex[0]} cy={vertex[1]} r="3.1" fill={selected.color}/>}
          </g>)}
        </g>
        <AxisHandles models={models} shared
          active={dimension} onCompare={aimAtAxis}/>
      </svg>
      {callouts.map(({ axis, side, point: [x, y] }) => {
        const [key, label] = measures[axis];
        const value = selected?.cells[axis].percentile;
        return <button type="button" key={key} className="capacity-metric-label" aria-label={'转到' + label + '视角'} onClick={() => aimAtAxis(axis)} data-side={side} data-metric={key}
          data-reading={Boolean(selected)} data-missing={Boolean(selected) && value === null}
          style={{ left: (x / spaceWidth * 100) + '%', top: (y / spaceHeight * 100) + '%' }} data-active={dimension === axis}>
          <span>{label}</span>
          {selected && <strong>{value == null ? '缺数据' : percentileText(value)}</strong>}
        </button>;
      })}
    </div>
    <div className="capacity-footer">
      <div className="capacity-roster" role="group" aria-label="叠合英雄">{portraits}</div>
      {selected && <dl className="capacity-detail" aria-label={selected.hero.name + ' · ' + selected.lane + '百分位'}
        style={{ '--hero-ink': selected.color } as CSSProperties}>
        {selected.cells.map(({ key, label, percentile, display }, i) => <div key={key} data-active={dimension === i}>
          <dt>{label}</dt>
          <dd><strong>{percentile === null ? '缺数据' : percentileText(percentile)}</strong>
            {percentile !== null && <span>数值 {display}</span>}</dd>
          <small>{dimensions[i].detail}</small>
        </div>)}
      </dl>}
    </div>
    <div className="capacity-reading">
      <span>同分路百分位 · 0–100<span style={{visibility: layout === 'shared' || selected ? 'visible' : 'hidden'}}>
        {layout === 'shared' ? ' · 同轴叠合' : ' · 聚焦放大'}
      </span></span>
      {dimension !== null && <span className="capacity-leader" role="status">
        {measures[dimension][1]} {best === null ? '暂无数据' : `最高 · ${leaders.map(heroName).join('、')} ${percentileText(best)}`}
      </span>}
    </div>
  </div>;
}
