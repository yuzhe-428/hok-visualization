import { useState } from 'react';
import { type Criterion, type LineupScore } from '../domain/lineup-score.ts';
import type { Hero } from '../domain/model.ts';
import { LineupRoutes } from './LineupRoutes.tsx';
import { Icon } from './ui.tsx';
import '../styles/lineup-review.css';


function Reasons({items}: {items: Criterion[]}) {
  return <>{items.map((item, i) =>
    <span className="rating-reason" key={i} data-earned={item.met}>
      {item.reason}<b>{item.met ? '' : '−'}{item.points} 分</b>
    </span>)}</>;
}

function Breakdown({score,active}: {score: LineupScore;active:number|null}) {
  return <div className="rating-list" role="table" aria-label="分项计分依据">
    <div className="rating-columns" role="row">
      <span role="columnheader">分项得分</span>
      <span role="columnheader">得分依据</span>
      <span role="columnheader">失分原因</span>
    </div>
    {score.groups.map((group,i) => <div className="rating-line" data-selected={i===active} key={group.name} role="row">
      <div className="rating-name" role="rowheader">{group.name} <b>{group.score}/20</b></div>
      <div className="rating-evidence" role="cell" aria-label="得分依据">
        {group.score ? <Reasons items={group.parts.filter(x=>x.met)}/> : '—'}
      </div>
      <div className="rating-evidence" role="cell" aria-label="失分原因">
        {group.score < 20 ? <Reasons items={group.parts.filter(x=>!x.met)}/> : '—'}
      </div>
    </div>)}
  </div>;
}

export function LineupReview({score, team, onPick, focus, onFocus}: {
  focus: number|null;
  onFocus: (slot:number|null)=>void;
  score: LineupScore;
  team: Hero[];
  onPick: (index:number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [active,setActive] = useState<number | null>(null);
  function showGroup(index: number) {
    if (index === active) {
      setActive(null);
      setExpanded(false);
    } else {
      setActive(index);
      setExpanded(true);
    }
  }
  return <div className="lineup-review">
    <div className="rating-overall">
      <h3>阵容分工</h3><span>阵容评分</span>
      <div className="rating-number" aria-live="polite" aria-atomic="true">
        <strong>{score.total}</strong><small> / 100</small>
      </div>
      <button className="rating-toggle" aria-expanded={expanded} aria-controls="lineup-score-details"
        type="button" onClick={() => {setExpanded(!expanded); setActive(null);}}>
        {expanded ? '收起明细' : '评分明细'}<Icon name="chevron" size={14}/>
      </button>
    </div>
    <LineupRoutes linked={focus} onLink={onFocus} team={team} score={score} active={active} onGroup={showGroup} onPick={onPick}/>
    <div id="lineup-score-details" hidden={!expanded}>
      {expanded && <Breakdown score={score} active={active}/>}
    </div>
  </div>;
}
