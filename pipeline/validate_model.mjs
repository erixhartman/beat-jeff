// Reproduce the published exploratory holdout, with no third-party dependencies.
// Run from any directory: node pipeline/validate_model.mjs
import { readFileSync, writeFileSync } from 'node:fs'
function validate(statsText, matchText) {
  function parse(t) {
    const [header,...lines]=t.trim().split(/\r?\n/); const h=header.split(",");
    return lines.map(l=>{const f=l.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g).filter(x=>x!=="").map(x=>x.replace(/,$/,"").replace(/^"|"$/g,"").replace(/""/g,'"'));if(f.length!==h.length)throw Error("CSV field count mismatch");return Object.fromEntries(h.map((k,i)=>[k,f[i]]))});
  }
  const stats=parse(statsText), matches=parse(matchText), cats=["R","HR","RBI","SB","AVG","OPS","W","SV","K","ERA","WHIP","KBB"];
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const corr=(a,b)=>{const ma=mean(a),mb=mean(b);return a.reduce((s,x,i)=>s+(x-ma)*(b[i]-mb),0)/Math.sqrt(a.reduce((s,x)=>s+(x-ma)**2,0)*b.reduce((s,x)=>s+(x-mb)**2,0))};
  const obs=[];
  for(const y of [2023,2024,2025,2026]){
    const weeks=Array.from({length:8},(_,i)=>stats.filter(r=>+r.season===y&&+r.week===i+1));
    const teams=[...new Set(weeks[0].map(r=>r.team))];
    if(teams.length!==12||weeks.some(rows=>rows.length!==12||teams.some(t=>rows.filter(r=>r.team===t).length!==1)))throw Error("Incomplete early weeks "+y);
    const lateMatches=matches.filter(r=>+r.season===y&&+r.week>8&&r.bracket==="Regular season");
    for(const team of teams){
      const x=cats.map(c=>mean(weeks.map(rows=>{
        const val=r=>{const raw=r[c].replace(/\*$/,"");if(!raw||!Number.isFinite(Number(raw)))throw Error("Missing category "+c);return Number(raw)*(["ERA","WHIP"].includes(c)?-1:1)};
        const own=val(rows.find(r=>r.team===team));return mean(rows.filter(r=>r.team!==team).map(r=>own>val(r)?1:own===val(r)?.5:0));
      })));
      const late=lateMatches.filter(r=>r.team1===team||r.team2===team);
      if(!late.length)throw Error("No late matchups");
      const target=mean(late.map(r=>{const a=+r.score1,b=+r.score2;if(!Number.isFinite(a+b)||a<0||b<0||a+b>12)throw Error("Invalid matchup");return ((r.team1===team?a:b)+(12-a-b)*.5)/12}));
      obs.push({y,x,target,n:late.length});
    }
  }
  const train=obs.filter(r=>r.y<2026),test=obs.filter(r=>r.y===2026);
  const weights=cats.map((c,i)=>.5+corr(train.map(r=>r.x[i]),train.map(r=>r.target)));
  const predict=(r,w)=>r.x.reduce((s,x,i)=>s+x*w[i],0)/w.reduce((a,b)=>a+b,0);
  const metric=p=>{const a=test.map(r=>r.target);return {mae:mean(p.map((x,i)=>Math.abs(x-a[i]))),pearson:corr(p,a),rmse:Math.sqrt(mean(p.map((x,i)=>(x-a[i])**2)))}};
  const constant=mean(train.map(r=>r.target)), cp=test.map(()=>constant);
  return {trainYears:[2023,2024,2025],testYear:2026,trainN:train.length,testN:test.length,cutoffWeek:8,testWeeks:test[0].n,weights:Object.fromEntries(cats.map((c,i)=>[c,weights[i]])),equal:metric(test.map(r=>predict(r,cats.map(()=>1)))),weighted:metric(test.map(r=>predict(r,weights))),constant:{mae:mean(cp.map((x,i)=>Math.abs(x-test[i].target))),rmse:Math.sqrt(mean(cp.map((x,i)=>(x-test[i].target)**2)))},constantPrediction:constant};
}
const input = name => readFileSync(new URL('data/'+name, import.meta.url), 'utf8');
const result = validate(input('weekly_stats.csv'), input('weekly.csv'));
writeFileSync(new URL('../public/data/model-validation.json', import.meta.url), JSON.stringify(result, null, 2)+'\n');
console.log(JSON.stringify(result, null, 2));
