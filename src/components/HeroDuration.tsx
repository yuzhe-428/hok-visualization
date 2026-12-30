import { percentage } from '../domain/analytics.ts';
import type { HeroId, MetaData, ProfileData } from '../domain/model.ts';

const intervals = ['0–12 分钟', '12–18 分钟', '18 分钟以上'];
const source = 'tianyuan';

function matchTime(seconds: number | null | undefined) {
  if (seconds == null) return '—';
  const time = Math.round(seconds);
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
}

export function HeroDuration({ id, profile, sourceInfo }: {
  id: HeroId;
  profile: ProfileData;
  sourceInfo: MetaData['durationSources'];
}) {
  const stats = profile.durations[source][id];
  const average = profile.averageSeconds?.[id];
  const { intervals: sourceIntervals } = sourceInfo[source];
  const highest = Math.max(...(stats?.flatMap((cell) => cell ? [cell.win] : []) ?? []));

  return <div className="hero-duration">
    <h4 className="duration-heading">对局时长</h4>
    <div className="duration-averages" title="平均时长 · 分:秒">
      <div><span>胜局均时</span><b>{matchTime(average?.won)}</b></div>
      <div><span>败局均时</span><b>{matchTime(average?.lost)}</b></div>
    </div>
    <table className="duration-table" aria-label="各时长区间的胜率和对局占比">
      <thead><tr><th scope="col">时长区间</th><th scope="col">胜率</th><th scope="col">占比</th></tr></thead>
      <tbody>{intervals.map((label, index) => {
        const cell = stats?.[index];
        const share = cell?.share;
        const isHighest = cell?.win === highest;
        return <tr key={label} data-interval={index} className={isHighest ? 'duration-highest' : undefined} title={sourceIntervals[index]}>
          <th scope="row">{label}{isHighest && <span className="duration-best">胜率最高</span>}</th>
          <td>{percentage(cell?.win)}</td>
          <td>
            {share != null && <i style={{ width: percentage(share) }} aria-hidden="true" />}
            <span>{percentage(share, 1)}</span>
          </td>
        </tr>;
      })}</tbody>
    </table>
    {!stats?.some(Boolean) && <p className="duration-empty">时长记录缺失</p>}
  </div>;
}
