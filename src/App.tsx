import { useEffect, useLayoutEffect, useMemo, useReducer, useState } from 'react';
import { localAsset, type DashboardData } from './data.ts';
import { rankHeroes } from './domain/analytics.ts';
import { draftReducer, initialDraft, placeProblem, withDraftLanes } from './domain/draft.ts';
import { lanes, zoneNames, type HeroId, type Lane, type Metric, type Stage, type Zone } from './domain/model.ts';
import { DraftStage } from './components/DraftStage.tsx';
import { MetaOverview } from './components/MetaOverview.tsx';
import { lineupReducer, newLineup } from './domain/lineup-slots.ts';
import { LineupStage } from './components/LineupStage.tsx';
import { Icon } from './components/ui.tsx';

const stages: Array<{ id: Stage; label: string }> = [
  { id: 'meta', label: '英雄总览' }, { id: 'lineup', label: '阵容评估' }, { id: 'draft', label: 'BP 决策' },
];
const banLimit = 10;
const previewWheel = import.meta.env.MODE === 'wheel-preview';

function useMotion() {
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handle = () => setSystemReduced(media.matches);
    media.addEventListener('change', handle);
    return () => media.removeEventListener('change', handle);
  }, []);
  return { motion: !systemReduced && !reduced, systemReduced, setReduced };
}

export function App({ data }: { data: DashboardData }) {
  const { meta, profiles, relations } = data;
  const baseHeroes = useMemo(() => meta.heroes.filter((hero) => hero.id === hero.baseId).map(withDraftLanes), [meta.heroes]);
  const draftRoster = useMemo(() => new Map(baseHeroes.map((hero) => [hero.id, hero])), [baseHeroes]);
  const heroesById = useMemo(() => new Map(meta.heroes.map((hero) => [hero.id, hero])), [meta.heroes]);
  const [lane, setLane] = useState<Lane>('中路');
  const [metric, setMetric] = useState<Metric>('pick');
  const [profileFocus, setProfileFocus] = useState(() =>
    rankHeroes(meta.heroes.filter((hero) => hero.lanes[0] === '中路'), 'pick')[0]?.id ?? meta.heroes[0].id);
  const [draftFocus, setDraftFocus] = useState(() => heroesById.get(profileFocus)?.baseId ?? profileFocus);
  const [state, dispatch] = useReducer(draftReducer, previewWheel ? {
    draft: { ally:[144,531,521,547,509], enemy:[166,178,109,174,187], ban:[] }, history:[]
  } : initialDraft);
  const [lineup, dispatchLineup] = useReducer(lineupReducer, undefined, newLineup);
  const [overview, setOverview] = useState(false);
  const [stage, setStage] = useState<Stage>(previewWheel ? 'draft' : 'meta');
  const [notice, setNotice] = useState({ text: '', id: 0 });
  const { motion, systemReduced, setReduced } = useMotion();

  useLayoutEffect(()=>{
    if (previewWheel) document.getElementById('draft')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  },[]);

  useEffect(() => {
    if (!notice.text) return;
    const timer = window.setTimeout(() => setNotice({ text: '', id: notice.id }), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (overview) return;
    let frame = 0;
    function readPosition() {
      frame = 0;
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        setStage('draft');
        return;
      }
      const current = [...stages].reverse().find(({ id }) =>
        (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= Math.min(210, window.innerHeight * 0.31));
      setStage(current?.id ?? 'meta');
    }
    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(readPosition);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [overview]);

  function notify(text: string) {
    setNotice((previous) => ({ text, id: previous.id + 1 }));
  }

  function selectHero(id: HeroId) {
    const hero = heroesById.get(id);
    if (!hero) return;
    setLane(hero.lanes[0]);
    setProfileFocus(id);
  }

  function go(next: Stage) {
    setStage(next);
    const target = document.getElementById(next);
    target?.scrollIntoView({ block: 'start', behavior: motion ? 'smooth' : 'instant' });
  }

  function toggleOverview() {
    if (overview) {
      setOverview(false);
      requestAnimationFrame(() => go(stage));
      return;
    }
    setOverview(true);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function chooseLane(next: Lane) {
    setLane(next);
    const best = rankHeroes(meta.heroes.filter((hero) => hero.lanes[0] === next), metric)[0];
    if (best) setProfileFocus(best.id);
  }

  function place(id: HeroId, zone: Zone) {
    const hero = heroesById.get(id);
    if (!hero || hero.id !== hero.baseId) return false;
    const problem = placeProblem(state.draft, id, zone, banLimit);
    if (problem) {
      notify(problem);
      return false;
    }
    dispatch({ type: 'place', id, zone, banLimit });
    setDraftFocus(id);
    notify(hero.name + (zone === 'ban' ? '已进入禁用区' : '已加入' + zoneNames[zone]));
    return true;
  }

  function remove(id: HeroId) {
    dispatch({ type: 'remove', id });
    notify((heroesById.get(id)?.name ?? '英雄') + '已移回候选环');
  }

  return (
    <div className={'app' + (overview ? ' overview-mode' : '')} data-motion={motion ? 'on' : 'off'} data-stage={stage}>
      <a href="#meta" className="skip-link">跳转到图表</a>
      <header className="site-header">
        <div className="shell header-inner">
          <button className="brand" type="button" onClick={() => {
            if (overview) setOverview(false);
            setStage('meta');
            window.scrollTo({ top: 0, behavior: motion ? 'smooth' : 'instant' });
          }}>
            <span className="brand-mark"><Icon name="mark" size={24} /></span>
            <span>峡谷情报<small>HONOR OF KINGS</small></span>
          </button>
          <nav className="stage-nav" aria-label="三个分析阶段">
            {stages.map(({ id, label }) => <button key={id} type="button" onClick={() => go(id)}
              aria-current={stage === id ? 'step' : undefined}>{label}</button>)}
          </nav>
          <div className="header-actions">
            <button type="button" className="button motion-toggle" aria-label="减少动效" aria-pressed={!motion}
              disabled={systemReduced} title={systemReduced ? '遵循系统的减少动效设置' : '切换减少动效'}
              onClick={() => setReduced(motion)}><Icon name="motion" size={18} /></button>
            <button type="button" className="button overview-toggle" aria-pressed={overview} onClick={toggleOverview}>
              <Icon name={overview ? 'focus' : 'grid'} size={16} /><span>{overview ? '退出总览' : '同屏总览'}</span>
            </button>
          </div>
        </div>
      </header>
      <main>
        {!overview && <div className="shell hero-shell">
          <section className="hero-banner" aria-labelledby="page-title">
            <div className="hero-content">
              <h1 id="page-title">我的本命<span>英雄</span></h1>
              <div className="hero-stats" aria-label="数据覆盖">
                <div><b>{baseHeroes.length}</b><span>可选英雄</span></div>
                <div><b>{lanes.length}</b><span>战术分路</span></div>
                <div><b>{meta.history.days}</b><span>历史榜单日</span></div>
              </div>
            </div>
            <div className="hero-artwork">
              <img className="hero-art" src={localAsset('art/gilded-gaze-geometry.webp')}
                alt="Gilded Gaze 几何图，蓝红标题、金色轮廓与细弧"
                width={1448} height={1086} fetchPriority="high" />
            </div>
          </section>
        </div>}
        {overview && <div className="shell overview-heading"><h1>峡谷同屏总览</h1></div>}
        <div className="shell dashboard-body">
          <MetaOverview meta={meta} profiles={profiles}
            lane={lane} metric={metric} focused={profileFocus} motion={motion}
            onLane={chooseLane} onMetric={setMetric} onSelect={selectHero} />
          <LineupStage roster={draftRoster} combat={profiles.combat} state={lineup} dispatch={dispatchLineup} motion={motion} />
          <DraftStage heroes={baseHeroes} data={relations} draft={state.draft}
            lineup={lineup.current} onReplace={draft => dispatch({ type: 'replace', draft })}
            focused={draftFocus} banLimit={banLimit} motion={motion}
            canUndo={Boolean(state.history.length)} onInspect={setDraftFocus} onPlace={place} onRemove={remove}
            onUndo={() => { dispatch({ type: 'undo' }); notify('已撤销上一步 BP 操作'); }}
            onReset={() => { dispatch({ type: 'reset' }); notify('BP 阵容已清空'); }}
            onNotice={notify} />
        </div>
      </main>
      <footer className="site-footer shell">
        <span><Icon name="mark" size={16} /> 峡谷情报 · 课程实验 5</span>
        <span>数据来自实验资料包 · 天元之弈、苏苏的荣耀助手及英雄名录</span>
        <button className="button button-quiet" type="button" onClick={() => window.scrollTo({ top: 0, behavior: motion ? 'smooth' : 'instant' })}>
          返回顶部 <span aria-hidden="true">↑</span>
        </button>
      </footer>
      <div className="notice-region" role="status" aria-live="polite">
        {notice.text && <div key={notice.id} className="toast"><Icon name="info" size={17} /> {notice.text}</div>}
      </div>
    </div>
  );
}
