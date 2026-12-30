import { useEffect, useRef, useState } from 'react';
import { heroPortrait } from '../data.ts';
import { zoneOf } from '../domain/draft.ts';
import { lanes, zoneNames, type Hero, type HeroId, type Zone, type Draft, type Lane } from '../domain/model.ts';
import type { TeamSlots } from '../domain/lineup-slots.ts';
import { Icon, LaneIcon, Segments } from './ui.tsx';

export function LineupPicker({slot, team, roster, onPick, close, allowRemove = true, zone = 'ally', draft, banSide }: {
  banSide?: 'ally' | 'enemy';
  zone?: Zone;
  draft?: Draft;
  allowRemove?: boolean;
  slot: number;
  team: TeamSlots;
  roster: ReadonlyMap<HeroId,Hero>;
  onPick: (hero: Hero | null) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<Lane | 'all'>('all');
  const ban = zone === 'ban';
  const lane = ban ? filter : lanes[slot];
  const current = team[slot];
  const choices = [...roster.values()].filter(hero => lane === 'all' || hero.lanes.includes(lane))
    .sort((a,b) => Number(b.lanes[0] === lane) - Number(a.lanes[0] === lane) || b.pick - a.pick || a.id - b.id);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="lineup-picker" aria-labelledby="pick-heading"
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className={'lineup-picker-body' + (ban ? ' ban-picker' : '')}>
      <div className="lineup-picker-head">
        <h3 id="pick-heading">{ban
          ? <><Icon name="ring" size={20}/>{banSide ? zoneNames[banSide] : ''}禁用 · 第 {banSide ? Math.floor(slot / 2) + 1 : slot + 1} 位</>
          : <><LaneIcon lane={lanes[slot]} size={20} />{zoneNames[zone]} · {lanes[slot]}</>}</h3>
        <button type="button" className="button button-quiet" onClick={close} aria-label="关闭选人"><Icon name="close" size={16}/></button>
      </div>
      {ban && <Segments<Lane | 'all'> className="ban-lanes" label="禁用分路" value={filter} onChange={setFilter}
        options={[{ value: 'all', label: '全部' }, ...lanes.map(value => ({ value, label: value }))]} />}
      <div key={lane} className="lineup-options">
        {choices.map(hero => {
          const active = hero.id === current;
          const used = draft && zoneOf(draft, hero.id);
          const label = active ? '当前' : used === 'ban' ? '已禁用'
            : used ? zoneNames[used] + '已选' : team.includes(hero.id) ? '已选' : '';
          return <button key={hero.id} type="button" aria-pressed={active} data-id={hero.id}
            title={hero.name} aria-label={hero.name + (label ? '，' + label : '')}
            disabled={!!label && !active} onClick={() => active ? close() : onPick(hero)}>
            <span className="portrait-frame">
              <img src={heroPortrait(hero.id)} alt="" draggable={false} width="68" height="68"/>
              {label && <small>{label}</small>}
            </span>
            <span className="portrait-name">{hero.name.replace(/^元流之子\((.+)\)$/, '元流·$1')}</span>
          </button>;
        })}
      </div>
      {allowRemove && current != null && <button className="button button-quiet" type="button" onClick={() => onPick(null)}>
        移出{roster.get(current)?.name}
      </button>}
    </div>
  </dialog>;
}
