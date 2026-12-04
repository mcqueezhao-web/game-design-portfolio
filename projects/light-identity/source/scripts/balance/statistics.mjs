export function distribution(values){
 const a=values.filter(Number.isFinite).sort((a,b)=>a-b),n=a.length;if(!n)return {n:0,mean:null,median:null,p10:null,p90:null,p95:null,ci95:null};
 const mean=a.reduce((x,y)=>x+y,0)/n,q=p=>a[Math.round((n-1)*p)],se=n>1?Math.sqrt(a.reduce((t,x)=>t+(x-mean)**2,0)/(n-1)/n):null;
 return {n,mean,median:q(.5),p10:q(.1),p90:q(.9),p95:q(.95),ci95:se===null?null:[mean-1.96*se,mean+1.96*se]};
}
export function proportion(k,n){
 if(!n)return {k,n,p:null,ci95:null};const p=k/n,z=1.96,den=1+z*z/n,center=(p+z*z/(2*n))/den,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;
 return {k,n,p,ci95:[center-half,center+half]};
}
export function summarizeGroups(groups){
 const pairs=groups.A.map((a,i)=>{const b=groups.B[i];if(a.seed!==b.seed)throw Error('Unpaired seeds');return {seed:a.seed,n1:Number(b.cards.some(c=>c.recruited.night===1))-Number(a.cards.some(c=>c.recruited.night===1)),n1Held:(b.nights[1].endHeld??0)-(a.nights[1].endHeld??0),n2Held:b.nights[2]&&a.nights[2]?b.nights[2].endHeld-a.nights[2].endHeld:null,health:b.health-a.health,score:b.settledScore-a.settledScore,rngDiverged:a.endRng!==b.endRng,initialIdentical:a.initialHash===b.initialHash};});
 return {A:summarize(groups.A),B:summarize(groups.B),C:{present:summarize(groups.A.filter(r=>r.nights[1].oldPresent)),absent:summarize(groups.A.filter(r=>!r.nights[1].oldPresent))},paired:{n:pairs.length,identicalInitial:pairs.every(p=>p.initialIdentical),rngDiverged:pairs.filter(p=>p.rngDiverged).length,n1RateDelta:distribution(pairs.map(p=>p.n1)),n1HeldDelta:distribution(pairs.map(p=>p.n1Held)),n2HeldDelta:distribution(pairs.map(p=>p.n2Held)),healthDelta:distribution(pairs.map(p=>p.health)),scoreDelta:distribution(pairs.map(p=>p.score))}};
}
export function classifyPriorSafe(run){
 // Slot identity stays fixed within a night. Inspect events expose Safe before resolution;
 // a successful blind recruit / mistaken kill exposing Safe at departure does not qualify.
 const publicSlots=new Set(),qualified=new Set();
 for(const e of run.events??[]){
  if(e.type==='event'&&e.data.kind==='inspect'&&e.data.identity==='safe')publicSlots.add(e.night+':'+e.data.target);
  if(e.type==='attempt'&&e.data.known==='safe')publicSlots.add(e.night+':'+e.data.target);
  if(e.type==='leave'&&publicSlots.has(e.night+':'+e.data.cell.id))qualified.add(e.night+':'+e.data.cell.personId);
 }
 return run.safe.map(e=>({...e,priorPublic:qualified.has(e.night+':'+e.personId)?true:['notRecruitedAtStop','protectedAtStop','identityChanged'].includes(e.outcome)?null:false}));
}
export function summarize(runs){
 const rate=f=>proportion(runs.filter(f).length,runs.length),allcards=runs.flatMap(r=>r.cards),periods=runs.flatMap(r=>r.periods.filter(p=>p.decisions.length));
 const blocked=(p)=>p.decisions.some(d=>d.knownSafe>0&&!d.safeGrowth),why={};
 for(const p of periods){for(const key of new Set(p.decisions.flatMap(d=>d.blocked.map(b=>b.reason))))why[key]=(why[key]??0)+1;}
 why.oldPatrolDeparture=periods.filter(p=>p.oldDeparted.length).length;
 why.departedSafeHistory=periods.filter(p=>p.decisions.some(d=>d.departedSafe.length)).length;
 const starter={};for(const r of runs)for(const [id,a]of Object.entries(r.starter)){
  const z=starter[id]??={draws:0,uses:0,usedDraws:0,unable:0,targetSum:0,assessed:0,reasons:{}};
  for(const k of ['draws','uses','usedDraws','unable','targetSum','assessed'])z[k]+=a[k];for(const [k,n]of Object.entries(a.reasons))z.reasons[k]=(z.reasons[k]??0)+n;
 }
 const safe=runs.flatMap(r=>r.safe),safeReasons={};for(const e of safe)if(e.outcome!=='招募')safeReasons[e.outcome]=(safeReasons[e.outcome]??0)+1;
 const prior=safe.filter(e=>e.priorPublic===true),priorReasons={};for(const e of prior)if(e.outcome!=='招募')priorReasons[e.outcome]=(priorReasons[e.outcome]??0)+1;
 const delay=key=>{
  const observed=distribution(allcards.map(c=>c[key]));
  // Ratio-of-totals mean: cluster uncertainty by Run, not by correlated cards.
  const residuals=runs.map(r=>r.cards.filter(c=>Number.isFinite(c[key])).reduce((s,c)=>s+c[key]-observed.mean,0));
  const se=runs.length>1&&observed.n?Math.sqrt(runs.length/(runs.length-1)*residuals.reduce((s,x)=>s+x*x,0))/observed.n:null;
  observed.ci95=se===null?null:[observed.mean-1.96*se,observed.mean+1.96*se];
  return {observed,censored:allcards.filter(c=>c[key]===null).length,censorReasons:Object.fromEntries([...new Set(allcards.map(c=>c.censorReason))].map(reason=>[reason,allcards.filter(c=>c[key]===null&&c.censorReason===reason).length])),total:allcards.length};
 };
 const metrics={};for(const key of ['legal','actionable','growth','safeGrowth']){
  metrics[key]={startPooled:periods.filter(p=>p.decisions[0][key]).length/Math.max(1,periods.length),anyPooled:periods.filter(p=>p.decisions.some(d=>d[key])).length/Math.max(1,periods.length),perRun:distribution(runs.map(r=>{const ps=r.periods.filter(p=>p.decisions.length);return ps.length?ps.filter(p=>p.decisions[0][key]).length/ps.length:null;}))};
 }
 const byNight={};for(const night of [1,2]){
  const reached=runs.filter(r=>r.nights[night]);
  byNight[night]={reached:reached.length,completed:reached.filter(r=>r.nights[night].completed).length,
   recruitRate:proportion(reached.filter(r=>r.cards.some(c=>c.recruited.night===night)).length,reached.length),
   firstRecruit:distribution(reached.map(r=>r.cards.find(c=>c.recruited.night===night)?.recruited.round)),
   recruited:distribution(reached.map(r=>r.cards.filter(c=>c.recruited.night===night).length)),
   cumulativeRecruited:distribution(reached.map(r=>r.cards.filter(c=>c.recruited.night<=night).length)),
   startHeld:distribution(reached.map(r=>r.nights[night].startHeld)),endHeld:distribution(reached.map(r=>r.nights[night].endHeld)),
   health:distribution(reached.map(r=>r.nights[night].health)),score:distribution(reached.map(r=>r.nights[night].score))};
 }
 const firstRecruitUse=Array.from({length:6},(_,i)=>{
  const cs=runs.map(r=>r.cards.find(c=>c.recruited.night===1)).filter(c=>c?.recruited.round===i+1);
  return {round:i+1,n:cs.length,drawN1:proportion(cs.filter(c=>c.drawn?.night===1).length,cs.length),effectiveN1:proportion(cs.filter(c=>c.effective?.night===1).length,cs.length),effectiveByN2:proportion(cs.filter(c=>c.effective).length,cs.length)};
 });
 const snowball={};for(const success of [true,false]){
  const rs=runs.filter(r=>r.attempts[0]?.success===success),later=r=>r.attempts.find(a=>a.success&&a.sequence>r.attempts[0].sequence);
  snowball[success?'success':'failure']={n:rs.length,laterSuccess:proportion(rs.filter(later).length,rs.length),delay:distribution(rs.map(r=>later(r)?later(r).tick-r.attempts[0].tick:null)),n1Growth:distribution(rs.map(r=>r.nights[1].endHeld)),n2Growth:distribution(rs.map(r=>r.nights[2]?.endHeld)),health:distribution(rs.map(r=>r.health)),score:distribution(rs.map(r=>r.settledScore)),failed:proportion(rs.filter(r=>r.outcome==='failed').length,rs.length)};
 }
 return {n:runs.length,periods:periods.length,byNight,metrics,blockedPeriods:periods.filter(blocked).length,blockedPerRun:distribution(runs.map(r=>r.periods.filter(blocked).length)),blockedReasons:why,
  oldTriggers:distribution(runs.map(r=>r.oldTriggers)),oldSafe:distribution(runs.map(r=>r.oldSafe)),closedWindows:distribution(runs.map(r=>r.closedWindows)),
  safeConversion:{safe:safe.length,recruited:safe.filter(e=>e.outcome==='招募').length,reasons:safeReasons},
  priorSafeConversion:{safe:prior.length,recruited:prior.filter(e=>e.outcome==='招募').length,reasons:priorReasons,unclassified:safe.filter(e=>e.priorPublic===null).length},
  fifo:{draw:delay('drawDelay'),effective:delay('effectiveDelay'),firstRecruitUse},starter,snowball,
  failed:rate(r=>r.outcome==='failed'),noRecruitByN2:rate(r=>!r.cards.length),noRecoveryByHorizon:rate(r=>{const b=r.periods.flatMap(p=>p.decisions).find(d=>d.knownSafe>0&&!d.safeGrowth);return b&&!r.attempts.some(a=>a.success&&a.sequence>b.sequence);}),
  health:distribution(runs.map(r=>r.health)),settledScore:distribution(runs.map(r=>r.settledScore)),unsettledScore:distribution(runs.map(r=>r.unsettledScore)),
  truncations:runs.filter(r=>r.truncated).map(r=>r.seed),capHits:runs.reduce((n,r)=>n+r.capHits,0),
  anomalies:{noGrowth:runs.filter(r=>!r.cards.length).slice(0,12).map(r=>r.seed),oldClosed:runs.filter(r=>r.closedWindows).slice(0,12).map(r=>r.seed),firstFailed:runs.filter(r=>r.attempts[0]?.success===false).slice(0,12).map(r=>r.seed)}};
}
