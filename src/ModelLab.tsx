import { useMemo, useState } from 'react'
import { useData, HCATS, PCATS, catLabel, norm, type Cat, type Values } from './data.ts'

type Result = { mae: number; rmse: number; pearson?: number }
type Validation = { trainN: number; testN: number; cutoffWeek: number; testWeeks: number; equal: Result; weighted: Result; constant: Result; weights: Record<Cat, number> }
const cats = [...HCATS, ...PCATS]
const round2 = (x: number) => Number(x.toFixed(2))
const pct = (x: number) => (100*x).toFixed(2) + ' pp'

export default function ModelLab() {
  const v = useData<Values>('values.json')
  const test = useData<Validation>('model-validation.json')
  const [mode, setMode] = useState<'weighted' | 'equal'>('weighted')
  const [view, setView] = useState<'top' | 'movers'>('movers')
  const [group, setGroup] = useState<'all' | 'B' | 'P'>('all')
  const [query, setQuery] = useState('')
  const rows = useMemo(() => {
    if (!v) return []
    const pool = v.pool.filter(p => p.z && p.overall != null).map(p => ({
      ...p, weightedRank: p.overall!, equalScore: round2(Object.values(p.z!).reduce((a,b) => a+b,0)),
      equalVar: 0, equalRank: 0
    }))
    for (const [g, replacement] of [['B',156],['P',108]] as const) {
      const list = pool.filter(p => p.g === g).sort((a,b) => b.equalScore-a.equalScore)
      const baseline = list[replacement-1]?.equalScore
      if (baseline == null) return []
      for (const p of list) p.equalVar = round2(p.equalScore-baseline)
    }
    pool.sort((a,b) => b.equalVar-a.equalVar || a.name.localeCompare(b.name) || a.g.localeCompare(b.g))
    pool.forEach((p,i) => { p.equalRank=i+1 })
    return pool.map(p => ({...p, delta:p.equalRank-p.weightedRank}))
  }, [v])
  if (!v || !test) return <p>Loading the model lab…</p>
  const shown = rows.filter(p => (group === 'all' || p.g === group) && (!query.trim() || norm(p.name).includes(norm(query.trim()))))
    .filter(p => view === 'top' || !!query.trim() || Math.min(p.equalRank,p.weightedRank)<=100)
    .sort((a,b) => view === 'movers' && !query.trim() ? Math.abs(b.delta)-Math.abs(a.delta) || a.weightedRank-b.weightedRank : mode === 'weighted' ? a.weightedRank-b.weightedRank : a.equalRank-b.equalRank).slice(0,25)
  return <section className="model-lab">
    <p className="rivalry-kicker">Inside the front office</p>
    <h2>Model lab</h2>
    <p className="lede">What changes when player value reflects the history of our league? Explore the ranking assumptions, then see what a held-out season can (and cannot) tell us.</p>
    <h3>Compare the rankings</h3>
    <p className="lede">{v.asOf}. Both views use the same player category z-scores and group-specific replacement levels. Only the category weights change. Ranks are across the full scored pool ({rows.length} player entries), not just the 500 displayed in Rankings.</p>
    <div className="controls">
      <div className="seg" role="group" aria-label="Valuation model">
        <button aria-pressed={mode==='equal'} onClick={()=>setMode('equal')}>Equal weights</button>
        <button aria-pressed={mode==='weighted'} onClick={()=>setMode('weighted')}>League weights</button>
      </div>
    </div>
    <div className="weight-grid" aria-label="Category weights">
      {cats.map(c=><div className="weight-row" key={c}><span>{catLabel(c)}</span><span className="weight-track" aria-hidden="true"><span style={{width: ((mode==='equal'?1:v.weights[c])/1.25*100)+'%'}} /></span><strong>{(mode==='equal'?1:v.weights[c]).toFixed(2)}×</strong></div>)}
    </div>
    <div className="controls">
      <div className="seg" role="group" aria-label="Player view">
        <button aria-pressed={view==='movers'} onClick={()=>setView('movers')}>Biggest movers</button>
        <button aria-pressed={view==='top'} onClick={()=>setView('top')}>Top players</button>
      </div>
      <div className="seg" role="group" aria-label="Player group">
        {(['all','B','P'] as const).map(g=><button key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}>{g==='all'?'All':g==='B'?'Hitters':'Pitchers'}</button>)}
      </div>
      <input className="search" type="search" aria-label="Find a player in comparison" placeholder="Find a player" value={query} onChange={e=>setQuery(e.target.value)} />
    </div>
    <p className="note">{view==='movers'&&!query.trim()?'Largest changes among players in either model’s top 100.':'Up to 25 matching players.'} A positive move means the league-weighted model ranks the player higher.</p>
    <div className="table-wrap" tabIndex={0}><table className="stats"><thead><tr><th className="l" scope="col">Player</th><th scope="col">Equal rank</th><th scope="col">League rank</th><th scope="col">Move</th><th scope="col">{mode==='weighted'?'League':'Equal'} value above replacement</th></tr></thead><tbody>
      {shown.map(p=><tr key={p.g+':'+p.name}><td className="l name">{p.name}</td><td>{p.equalRank}</td><td>{p.weightedRank}</td><td className={p.delta>0?'z-pos':p.delta<0?'z-neg':''}>{p.delta>0?'+':''}{p.delta}</td><td>{(mode==='weighted'?p.var:p.equalVar)?.toFixed(2)}</td></tr>)}
      {shown.length===0&&<tr><td className="l" colSpan={5}>No matching players.</td></tr>}
    </tbody></table></div>
    <details className="how note"><summary>Method and assumptions</summary><p>Category z-scores standardize player production against a rosterable pool; rate statistics are adjusted for playing time. The current league model weights each category by 0.5 plus its historical correlation with overall category win rate. The comparison holds these z-scores fixed (the original reference pool was selected using league weights). Replacement is the 156th hitter or 108th pitcher under each model. Equal-model ties use player name and group; the original league rank is preserved. Historical correlations include the categories being correlated and are descriptive, not causal or validated forecasts.</p></details>
    <h3>Does historical weighting help predict future results?</h3>
    <p className="lede">A separate, exploratory holdout: fit category weights on 2023–25 (36 team-seasons); use only weeks 1–8 of 2026 to predict weeks 9–22. The outcome is actual head-to-head category win share, counting ties as half a win.</p>
    <div className="table-wrap narrow" tabIndex={0}><table className="stats"><thead><tr><th className="l" scope="col">Model</th><th scope="col">Mean absolute error</th><th scope="col">RMSE</th><th scope="col">Correlation</th></tr></thead><tbody>
      <tr><td className="l">Constant (50%)</td><td>{pct(test.constant.mae)}</td><td>{pct(test.constant.rmse)}</td><td>—</td></tr>
      <tr><td className="l">Equal weights</td><td>{pct(test.equal.mae)}</td><td>{pct(test.equal.rmse)}</td><td>{test.equal.pearson?.toFixed(3)}</td></tr>
      <tr><td className="l">Historical weights</td><td>{pct(test.weighted.mae)}</td><td>{pct(test.weighted.rmse)}</td><td>{test.weighted.pearson?.toFixed(3)}</td></tr>
    </tbody></table></div>
    <p><strong>Finding:</strong> Historical weights do not show a clear predictive advantage over equal weighting in this holdout. Neither model establishes useful predictive correlation. Lower error is better.</p>
    <p className="note">Early features are all-play category win shares against all other teams in the same week. The training-only weights use 0.5 plus each early category’s correlation with later actual win share; predictions are normalized weighted averages. Yahoo’s rounded category stats may obscure close ties. This is a team-level diagnostic, not a player-ranking or draft-outcome backtest. The deployed ranking weights use all four seasons and are not tested here. Only 12 held-out teams, repeated managers, and no independent league. No evidence of improved 2027 results yet.</p>
  </section>
}
