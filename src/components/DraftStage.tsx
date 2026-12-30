import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { draftSlots, importLineup, setDraftSlot, initialDraft, zoneOf, type DraftSide } from '../domain/draft.ts';
import { allowedSlot, fromPerspective, mapSide, stepsFor, moveProblem, orderedDraftReducer, stepIndex } from '../domain/draft-order.ts';
import { zoneNames, zones, type Draft, type Hero, type HeroId, type RelationData, type Zone } from '../domain/model.ts';
import { LineupPicker } from './LineupPicker.tsx';
import { DraftBalance } from './DraftBalance.tsx';
import { Icon, Segments, StageHeading } from './ui.tsx';

interface DraftStageProps {
  heroes: Hero[];
  data: RelationData;
  draft: Draft;
  lineup: readonly (HeroId | null)[];
  onReplace: (next: Draft) => void;
  focused: HeroId;
  banLimit: number;
  motion: boolean;
  canUndo: boolean;
  onInspect: (id: HeroId) => void;
  onPlace: (id: HeroId, zone: Zone) => boolean;
  onRemove: (id: HeroId) => void;
  onUndo: () => void;
  onReset: () => void;
  onNotice: (message: string) => void;
}


function ImportLineupButton({enabled, onChoose}: {
  enabled: boolean; onChoose: (target: DraftSide) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus({preventScroll:true});
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div ref={wrapper} className="draft-import" onBlur={event=>{
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" className="button button-gold" disabled={!enabled}
      aria-expanded={open} aria-controls={open?'draft-import-options':undefined}
      title={enabled?'从阵容评估导入':'请先在阵容评估中选择英雄'}
      onClick={()=>setOpen(value=>!value)}>
      导入阵容 <Icon name="chevron" size={15}/>
    </button>
    {open && <div id="draft-import-options" className="draft-import-options" role="group" aria-label="选择导入方">
      {(['ally','enemy'] as const).map(side=>
        <button type="button" key={side} data-target={side} onClick={()=>{
          setOpen(false);
          trigger.current?.focus({preventScroll:true});
          onChoose(side);
        }}><span aria-hidden="true"/>导入{zoneNames[side]}</button>
      )}
    </div>}
  </div>;
}

export function DraftStage({
  heroes, data, draft: freeDraft, lineup, onReplace, focused: freeFocus, banLimit, motion, canUndo,
  onInspect, onPlace: placeFree, onRemove, onUndo, onReset, onNotice,
}: DraftStageProps) {
  const [ordered, setOrdered] = useState(false);
  const [match, commit] = useReducer(orderedDraftReducer, initialDraft);
  const [matchFocus, setMatchFocus] = useState(freeFocus);
  const [camp, setCamp] = useState<'blue' | 'red'>('blue');
  const red = ordered && camp === 'red';
  const draftSteps = stepsFor(red);
  const draft = useMemo(() => ordered ? fromPerspective(match.draft, red) : freeDraft,
    [ordered, match.draft, red, freeDraft]);
  const focused = ordered ? matchFocus : freeFocus;
  const index = stepIndex(match.draft);
  const step = draftSteps[index];
  const [picker, setPicker] = useState<{ zone: Zone; slot: number } | null>(null);
  const roster = useMemo(() => new Map(heroes.map((hero) => [hero.id, hero])), [heroes]);
  function inspect(id: HeroId) {
    if (ordered) setMatchFocus(id);
    else onInspect(id);
  }

  function onPlace(id: HeroId, zone: Zone) {
    if (!ordered) return placeFree(id, zone);
    const reason = moveProblem(draft, id, zone, banLimit, true, red);
    if (reason) {
      onNotice(reason);
      return false;
    }
    commit({ type: 'choose', zone: mapSide(zone, red), id, roster });
    inspect(id);
    return true;
  }

  function drop(id: HeroId, target: Zone | 'return' | null) {
    if (target === 'return' && zoneOf(draft, id)) {
      if (ordered) return false;
      onRemove(id);
      return true;
    }
    if (!target || target === 'return') {
      onNotice(target === 'return' ? '英雄已在候选区' : '请拖到我方、敌方或禁用区');
      return false;
    }
    return onPlace(id, target);
  }

  function openSlot(zone: Zone, slot: number) {
    const current = draftSlots(draft, zone, banLimit, roster)[slot];
    if (current != null) inspect(current);
    if (ordered && (current != null || !allowedSlot(draft, zone, slot, red))) return;
    setPicker({ zone, slot });
  }

  function pickHero(hero: Hero | null) {
    if (!picker) return;
    if (ordered) {
      if (hero) {
        commit({ type: 'choose', zone: mapSide(picker.zone, red), slot: picker.slot, id: hero.id, roster });
        inspect(hero.id);
      }
      setPicker(null);
      return;
    }
    const next = setDraftSlot(draft, picker.zone, picker.slot, hero, banLimit, roster);
    if (next !== draft) {
      onReplace(next);
      if (hero) inspect(hero.id);
    }
    setPicker(null);
  }

  function copyLineup(target: DraftSide) {
    if (ordered || !lineup.some(id => id != null)) return;
    const next = importLineup(draft, lineup, banLimit, roster, target);
    const team = zoneNames[target];
    if (next === draft) {
      onNotice(team + '已是这套阵容');
      return;
    }
    const other = target === 'ally' ? 'enemy' : 'ally';
    const cleared = ([other, 'ban'] as const).flatMap(zone => {
      const names = draft[zone].filter(id => next[target].includes(id)).map(id => roster.get(id)!.name);
      return names.length ? [zoneNames[zone] + '移出' + names.join('、')] : [];
    });
    onReplace(next);
    inspect(next[target][0]);
    onNotice([next[target].length + ' 名英雄已导入' + team, ...cleared].join('，'));
  }

  return (
    <section id="draft" className="stage stage-draft" data-camp={red ? 'red' : 'blue'} aria-labelledby="draft-title">
      <StageHeading number="03" title="BP 决策" id="draft-title">
        <div className="lineup-stage-actions draft-mode-actions">
          {ordered ? <div className="draft-turn" role="status" aria-live="polite" aria-atomic="true">
            <div><strong className={step?.side ?? 'complete'}>{step?.label ?? '禁选完成'}</strong>
              <span>{Math.min(index + 1, draftSteps.length)} / {draftSteps.length} 手</span>
            </div>
            <div className="draft-ticks" aria-hidden="true">
              {draftSteps.map((item, i) => <i key={i} title={item.phase + ' · ' + item.label}
                className={item.side + (i < index ? ' done' : i === index ? ' now' : '') +
                  (i && item.group !== draftSteps[i-1].group ? ' gap' : '')} />)}
            </div>
          </div> : <ImportLineupButton enabled={lineup.some(id => id != null)} onChoose={copyLineup}/>}
          {ordered && <div className="draft-side">
            <span>我方</span>
            <Segments<'blue' | 'red'> label="我方阵营" value={camp} options={[
              { value: 'blue', label: '蓝方' }, { value: 'red', label: '红方' },
            ]} onChange={side => {
              setCamp(side);
              onNotice('');
            }} />
          </div>}
          <div className="draft-toolbar">
            <button type="button" className="button button-quiet" disabled={ordered ? !match.history.length : !canUndo}
              onClick={() => ordered ? commit({ type: 'undo' }) : onUndo()}>
              <Icon name="undo" size={15} /> 撤销
            </button>
            <button type="button" className="button button-quiet" disabled={!zones.some((zone) => draft[zone].length)}
              onClick={() => ordered ? commit({ type: 'reset' }) : onReset()}>
              <Icon name="reset" size={15} /> 清空
            </button>
          </div>
          <button type="button" role="switch" aria-checked={ordered} aria-label="BP 模式" className="draft-mode-toggle"
            onClick={() => {
              setPicker(null);
              onNotice('');
              setOrdered(value => !value);
            }}>
            BP 模式<span aria-hidden="true" />
          </button>
        </div>
      </StageHeading>
      <div className="panel balance-panel">
        <DraftBalance key={ordered ? camp : 'free'} ordered={ordered} red={red} heroes={heroes} draft={draft}
          roster={roster} data={data} banLimit={banLimit} motion={motion} focused={focused}
          onInspect={inspect} onDrop={drop} onSlot={openSlot} />
      </div>
      {picker && <LineupPicker allowRemove={!ordered} banSide={ordered ? step?.side : undefined} zone={picker.zone} slot={picker.slot} draft={draft}
        team={draftSlots(draft, picker.zone, banLimit, roster)} roster={roster}
        close={() => setPicker(null)} onPick={pickHero} />}
    </section>
  );
}
