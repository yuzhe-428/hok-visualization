import { useMemo, useState } from 'react';
import { TeamRadialRing } from './TeamRadialRing.tsx';
import type { Hero } from '../domain/model.ts';
import { combatRows, type CombatData } from '../domain/lineup-combat.ts';
import { CapacitySpace } from './CapacitySpace.tsx';
import { TeamTerrain } from './TeamTerrain.tsx';
import { Segments } from './ui.tsx';
import '../styles/team-combat.css';

type Linked = {focus:number|null; onFocus:(index:number|null)=>void};
type TeamProps = Linked & {
  team:readonly (Hero|null)[];pool:Hero[];combat:CombatData;motion:boolean;visible:boolean;
  crystalFocus:number|null;onCrystalFocus:(index:number|null)=>void;
};

export function TeamCombat({team,pool,combat,focus,onFocus,crystalFocus,onCrystalFocus,motion,visible}:TeamProps) {
  const rows=useMemo(()=>combatRows(team,pool,combat),[team,pool,combat]);
  const [mode,setMode]=useState<'crystal'|'radial'>('crystal');
  return <div className="lineup-combat" hidden={!visible}>
    <div className="combat-grid">
      <TeamTerrain motion={motion && visible} rows={rows} focus={crystalFocus} linked={focus} onPick={onCrystalFocus}/>
      <section className="panel combat-card capacity-card" aria-label="同分路表现" data-mode={mode}>
        <div className="combat-head">
          <h3>同分路表现</h3>
          <Segments className="capacity-mode" label="同分路表现视图" value={mode}
            options={[{value:'crystal',label:'晶体空间'},{value:'radial',label:'径向柱图'}]}
            onChange={value=>{onFocus(null);setMode(value);}}/>
        </div>
        <div hidden={mode!=='crystal'}>
          <CapacitySpace rows={rows} focus={crystalFocus} linked={focus} onPick={onCrystalFocus}
            motion={motion&&visible&&mode==='crystal'}/>
        </div>
        {mode==='radial'&&<TeamRadialRing rows={rows} focus={focus} selected={crystalFocus} onFocus={onFocus}
          onPick={onCrystalFocus}/>}
      </section>
    </div>
  </div>;
}
