import { useMemo, useState, type Dispatch } from 'react';
import { scoreLineup } from '../domain/lineup-score.ts';
import type { LineupState, LineupAction } from '../domain/lineup-slots.ts';
import { lanes, type Hero, type HeroId, type ProfileData } from '../domain/model.ts';
import { LineupPicker } from './LineupPicker.tsx';
import { TeamCombat } from './TeamCombat.tsx';
import { LineupReview } from './LineupReview.tsx';
import { Icon, LaneIcon, StageHeading } from './ui.tsx';

export function LineupStage({ roster, combat, state, dispatch, motion }: {
  state: LineupState;
  dispatch: Dispatch<LineupAction>;
  combat: ProfileData['combat'];
  roster: ReadonlyMap<HeroId, Hero>;
  motion: boolean;
}) {
  const [focus,setFocus] = useState<number|null>(null);
  const [crystalFocus,setCrystalFocus] = useState<number|null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const occupants = useMemo(() => state.current.map(id =>
    id === null ? null : roster.get(id) ?? null), [state.current, roster]);
  const team = useMemo(() => occupants.filter((hero): hero is Hero => hero !== null), [occupants]);
  const pool=useMemo(()=>Array.from(roster.values()),[roster]);
  const score = useMemo(() => scoreLineup(team), [team]);
  const linked = focus ?? crystalFocus;

  return <section id="lineup" className="stage stage-lineup" aria-labelledby="lineup-title">
    <StageHeading number="02" title="我方阵容评估" id="lineup-title">
      <div className="lineup-stage-actions">
        <button className="button button-quiet" type="button" disabled={!state.history.length}
          onClick={()=>{setFocus(null);setCrystalFocus(null);dispatch({type:'undo'});}}><Icon name="undo" size={15}/> 撤销</button>
        <button className="button button-quiet" type="button" disabled={!team.length}
          onClick={()=>{setFocus(null);setCrystalFocus(null);dispatch({type:'clear'});}}>
          <Icon name="reset" size={15}/> 清空
        </button>
      </div>
    </StageHeading>
    <div className="panel lineup-sheet">
      {!score && <table className="lineup-board" aria-label="我方选人">
        <thead><tr>
          <th scope="col">分路</th>
          {lanes.map(lane => <th key={lane} scope="col" className="lineup-lane" data-lane={lane}>
            <span className="lineup-lane-name"><LaneIcon lane={lane} size={14}/>{lane}</span>
          </th>)}
        </tr></thead>
        <tbody><tr className="lineup-ally">
          <th scope="row">我方</th>
          {lanes.map((lane, index) => {
            const id = state.current[index];
            const hero = id == null ? undefined : roster.get(id);
            return <td key={lane}>
              <button className={'lineup-slot' + (hero ? '' : ' is-open')} type="button" data-side="ally"
                data-lane={lane} data-hero-id={id ?? undefined} aria-haspopup="dialog"
                aria-label={'我方' + lane + (hero ? '，替换' + hero.name : '，选人')}
                onClick={() => setSlot(index)}>
                {hero ? <><span>{hero.name}{hero.lanes[0] !== lane && <small>兼任</small>}</span>
                  <Icon name="chevron" size={13}/></> : <span>＋选人</span>}
              </button>
            </td>;
          })}
        </tr></tbody>
      </table>}
      {score && <LineupReview score={score}
        team={team} focus={linked} onFocus={setFocus} onPick={index=>{setFocus(null);setSlot(index);}}/>}
      {slot !== null && <LineupPicker slot={slot} team={state.current} roster={roster}
        close={() => setSlot(null)} onPick={hero => {
          setFocus(null);
          if (hero === null && slot === crystalFocus) setCrystalFocus(null);
          dispatch({type:'choose', slot, hero});
          setSlot(null);
        }}/>}
      {!score && <p className="lineup-progress" role="status">
        已选 {team.length} / 5
        <span>{team.length ? '还差' + (5 - team.length) + '人' : '选满五人查看阵容评分'}</span>
      </p>}
    </div>
    {combat&&<TeamCombat pool={pool} team={occupants} combat={combat} visible={Boolean(score)}
      focus={linked} onFocus={setFocus} motion={motion} crystalFocus={crystalFocus}
      onCrystalFocus={index=>{setFocus(null);setCrystalFocus(index);}}/>}
  </section>;
}
