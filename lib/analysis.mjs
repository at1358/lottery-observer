import {effectivePrediction} from './complete-prediction.mjs';
import {evaluate} from './domain.mjs';
import {historicalInterval} from './probability-forecast.mjs';
import {computeCombination,validateCombination} from './combination.mjs';
import {collectedSourceIds} from './combination-periods.mjs';
import {buildSimulationLedger,decimalUnits} from './simulation.mjs';

const key=(id,issue)=>id+':'+issue;
const day=t=>Number.isFinite(t)?new Date(t+28800000).toISOString().slice(0,10):null;
const fraction=(n,d)=>d?n/d:null;
const validDraw=d=>Number.isInteger(d.number)&&d.number>=1&&d.number<=49;
const total=(rows,fn)=>rows.reduce((n,r)=>n+Number(fn(r)),0);
const mean=(rows,fn)=>fraction(total(rows,fn),rows.length);
function tally(rows){
 const hits=total(rows,r=>r.hit);
 return {n:rows.length,hits,rate:fraction(hits,rows.length)};
}

// A finalized, source-specific deadline is evidence even where the draw feed
// supplies no exact timestamp. Never extrapolate dates from issue numbers.
function beforeClose(row,draw,period,customDate){
 const mappedAt=Date.parse(row.parsed?.sourceRules?.capturedAt);
 const seen=Math.max(Date.parse(row.first_seen),Number.isFinite(mappedAt)?mappedAt:0),actual=Date.parse(draw.drawn_at);
 const deadline=Date.parse(period?.deadline_at);
 const date=draw.draw_date||day(actual)||customDate||day(deadline);
 if(!date||!Number.isFinite(seen)||(!row.materialId&&row.historical)||(row.changed&2))return false;
 const cap=Date.parse(date+'T21:35:00+08:00');
 if(!(seen<cap)||Number.isFinite(actual)&&seen>=actual)return false;
 if(row.materialId)return row.wasBacktest===false;
 return period?.status==='collected'&&day(deadline)===date&&seen<deadline;
}

export function prepareAnalysis(data){
 const draws=data.draws.filter(validDraw).sort((a,b)=>+a.issue-+b.issue);
 const periods=new Map(),dates=new Map(),contexts=new Map();
 for(const p of data.periods){
  periods.set(key(p.source_id,p.issue),p);
  const date=day(Date.parse(p.deadline_at));
  if(!dates.has(p.issue))dates.set(p.issue,date);
  else if(dates.get(p.issue)!==date)dates.set(p.issue,null);
 }
 for(const draw of draws)contexts.set(draw.issue,{year:data.year,issue:draw.issue,draw,sources:data.sources,
  rules:data.rules,customMaterials:data.materials||[],predictions:[],customRecords:[],strict:[],strictCustom:[]});
 for(const original of [...data.predictions,...(data.records||[])]){
  const row=effectivePrediction(original),ctx=contexts.get(row.issue);
  if(!ctx||row.year!==data.year||row.deleted_batch)continue;
  const period=periods.get(key(row.source_id,row.issue));
  if(!row.materialId&&period?.status==='failed')continue;
  let parsed;
  try{parsed=typeof row.parsed==='string'?JSON.parse(row.parsed):row.parsed;}catch{continue;}
  if(!parsed?.valid||!parsed.values?.length)continue;
  const value={...row,parsed};
  ctx[row.materialId?'customRecords':'predictions'].push(value);
  if(beforeClose(value,ctx.draw,period,row.materialId?dates.get(row.issue):null))
   ctx[row.materialId?'strictCustom':'strict'].push(value);
 }
 return [...contexts.values()];
}

export function rankArchives(data){
 const contexts=prepareAnalysis(data),index=new Map(contexts.map((ctx,i)=>[ctx.issue,i]));
 const rows=new Map(data.sources.map(s=>[s.id,{...s,all:[],early:[],missing:0,edits:0}]));
 for(const p of data.periods){
  if(index.has(p.issue)&&p.status==='failed'&&rows.has(p.source_id))rows.get(p.source_id).missing++;
 }
 for(const ctx of contexts){
  for(const p of ctx.predictions){
   const item=rows.get(p.source_id);
   if(!item)continue;
   item.edits+=Number(p.edits||0);
   const verdict=evaluate(p,ctx.draw,ctx.rules).status;
   if(!['win','loss'].includes(verdict))continue;
   const entry={issue:p.issue,hit:verdict==='win',chance:null};
   item.all.push(entry);
   if(!ctx.strict.includes(p))continue;
   // Expand the original condition with its own number tables, including kills.
   const expanded=computeCombination({year:data.year,baseNumbers:[],steps:[{type:'source',mode:'auto',sourceId:p.source_id}]},ctx);
   if(expanded.status==='complete'&&expanded.numbers.includes(ctx.draw.number)===entry.hit)
    entry.chance=expanded.total/49;
   item.early.push(entry);
  }
 }
 return [...rows.values()].map(({all,early,...s})=>{
  const strict=tally(early),theory=early.every(r=>r.chance!==null)?mean(early,r=>r.chance):null;
  return {...s,all:tally(all),strict,theory,excess:theory===null?null:strict.rate-theory,
   interval:historicalInterval(strict.hits,strict.n),
   recent:[10,30,60].map(n=>tally(early.filter(r=>index.get(r.issue)>=contexts.length-n)))};
 }).sort((a,b)=>(b.strict.rate??-1)-(a.strict.rate??-1)||b.strict.n-a.strict.n);
}

export function researchPlan(input,year){
 return validateCombination({...input,year,name:input?.name||'手选组合',targetMode:'upcoming',
  calculation:{enabled:false,refreshSources:false},push:{enabled:false}});
}
function streak(rows,predicate){
 let longest=0,current=0;
 for(const r of rows){current=predicate(r)?current+1:0;longest=Math.max(current,longest);}
 return longest;
}
function ledger(rows,config,details=false){
 const {stats,rows:transactions}=buildSimulationLedger(config,{
  historyScope:{active:true,eligibleIssues:rows.map(r=>r.issue)},periods:rows
 },rows.map(r=>({year:config.year,issue:r.issue,number:r.number})));
 let peak=config.initialCapitalCents,drawdown=0;
 const entries=[];
 for(const r of transactions){
  peak=Math.max(peak,r.balanceCents);
  const dip=peak-r.balanceCents;
  drawdown=Math.max(drawdown,dip);
  if(details)entries.push({issue:r.issue,stake:r.stakeCents,returned:r.returnCents,profit:r.profitCents,balance:r.balanceCents,dip});
 }
 const paid=transactions.filter(r=>r.status==='settled');
 const payout=Math.floor((config.stakeCents*config.oddsHundredths+50)/100);
 return {...stats,drawdown,...(details?{entries}:{}),lossRun:streak(paid,r=>r.profitCents<0),
  breakEven:fraction(stats.totalStakeCents,paid.length*payout),
  roi:fraction(stats.profitCents,stats.totalStakeCents)};
}
function result(ctx,numbers){
 return {year:ctx.year,issue:ctx.issue,status:'complete',number:ctx.draw.number,numbers,hit:numbers.includes(ctx.draw.number)};
}
function metrics(rows,config,split){
 const validation=rows.filter(r=>+r.issue>=split),training=rows.filter(r=>+r.issue<split);
 return {...tally(rows),recent:tally(rows.slice(-30)),training:tally(training),validation:tally(validation),
  theory:mean(rows,r=>r.numbers.length/49),average:mean(rows,r=>r.numbers.length),empty:total(rows,r=>!r.numbers.length),
  misses:streak(rows,r=>!r.hit),simulation:ledger(rows,config,true)};
}
function exclusionReport(rows,plan){
 if(!rows.length||plan.algorithm==='score15')return [];
 const conditions=rows[0].trace.filter(t=>t.role==='condition');
 return conditions.flatMap((step,i)=>{
  if(step.mode!=='exclude')return [];
  const solo=[],without=[],original=[],impacts=[];
  for(const r of rows){
   const filters=r.trace.filter(t=>t.role==='condition'),current=filters[i];
   const keep=r.base.filter(n=>filters.every(t=>t.mode!=='include'||t.matched.includes(n)));
   const others=filters.filter(t=>t.mode==='exclude'&&t!==current);
   const alone=keep.filter(n=>!current.matched.includes(n));
   const minus=keep.filter(n=>!others.some(t=>t.matched.includes(n)));
   const record=numbers=>({...r.out,numbers,hit:numbers.includes(r.out.number)});
   solo.push(record(alone));without.push(record(minus));original.push(r.out);
   impacts.push({eligible:keep.includes(r.out.number),killed:keep.includes(r.out.number)&&!alone.includes(r.out.number),
    rescued:minus.includes(r.out.number)&&!r.out.hit,removed:keep.length-alone.length,
    unique:minus.length-r.out.numbers.length,left:current.remaining.length});
  }
  const describe=values=>({...tally(values),average:mean(values,r=>r.numbers.length)});
  return [{index:i,name:step.label,original:describe(original),solo:describe(solo),without:describe(without),
   eligible:total(impacts,r=>r.eligible),killed:total(impacts,r=>r.killed),rescued:total(impacts,r=>r.rescued),
   unique:mean(impacts,r=>r.unique),overlap:mean(impacts,r=>r.removed-r.unique),left:mean(impacts,r=>r.left),
   issues:original.filter((r,i)=>impacts[i].killed).map(r=>r.issue)}];
 });
}

// Attribute only winners that survived the base and every keep condition.
// A shared kill is one missed draw, even when multiple rules removed it.
function missedDraws(rows,plan){
 if(plan.algorithm==='score15')return [];
 const missed=[];
 for(const {out,trace,base} of rows){
  if(out.hit||!base.includes(out.number))continue;
  const steps=trace.filter(t=>t.role==='condition');
  if(steps.some(t=>t.mode==='include'&&!t.matched.includes(out.number)))continue;
  const killers=steps.flatMap((step,index)=>step.mode==='exclude'&&step.matched.includes(out.number)?
   [{index,name:step.label,kind:step.kind,values:step.values}]:[]);
  if(killers.length)missed.push({issue:out.issue,number:out.number,killers});
 }
 return missed;
}

export function comparePlans(data,input,plans){
 const year=data.year,from=Number(input.from??1),to=Number(input.to??366);
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to>366||from>to)throw Error('期号范围应为001–366，起始期不能晚于结束期');
 const config={year,initialCapitalCents:decimalUnits(input.capital??2000,{label:'初始本金'}),
  stakeCents:decimalUnits(input.stake??10,{min:.01,max:1000000,label:'每号金额'}),
  oddsHundredths:decimalUnits(input.odds??47,{min:1,max:10000,label:'返还倍数'}),selectionMode:'all',selectedNumbers:[],overrides:{}};
 const historical=input.history===true;
 const alternate=input.otherOdds!==undefined&&input.otherOdds!==''?
  {...config,oddsHundredths:decimalUnits(input.otherOdds,{min:1,max:10000,label:'对照返还倍数'})}:null;
 const contexts=prepareAnalysis(data).filter(c=>+c.issue>=from&&+c.issue<=to).map(c=>historical?c:{...c,predictions:c.strict,customRecords:c.strictCustom});
 const series=[],primary=[],plan=plans[0];
 for(const [index,p] of plans.entries()){
  const values=new Map(),ids=p.historyScope==='collected-common'?collectedSourceIds(p):[];
  const entry={name:p.name,plan:p,values,chosen:true,errors:new Set()};
  series.push(entry);
  const scorePools=new Map();
  if(!index&&p.algorithm==='score15'){
   for(const count of [5,10,20,24,36]){
    const v=new Map();scorePools.set(count,v);
    series.push({name:'评分前 '+count+' 码',values:v,errors:new Set()});
   }
  }
  for(const ctx of contexts){
   if(ids.some(id=>!ctx.predictions.some(r=>r.source_id===id&&!r.parsed.warnings?.length))){
    entry.errors.add('未集齐共同采集资料');continue;
   }
   const computed=computeCombination(p,ctx);
   if(computed.status!=='complete'){
    if(entry.errors.size<3)entry.errors.add(computed.errors[0]);
    continue;
   }
   const out=result(ctx,computed.numbers);
   values.set(ctx.issue,out);
   if(index)continue;
   primary.push({out,base:computed.baseNumbers,trace:computed.trace});
   for(const [count,map] of scorePools){
    if(computed.scoreDetails.length>=count)map.set(ctx.issue,result(ctx,computed.scoreDetails.slice(0,count).map(v=>v.number).sort((a,b)=>a-b)));
   }
  }
 }
 // Size comparisons must not shrink the parent cohort just because a
 // constrained pool cannot provide the larger research-only variant.
 const candidates=series.filter(s=>s.plan||s.values.size===series[0].values.size&&s.values.size);
 if(!plan.algorithm&&plan.steps.length){
  const exclusions=primary[0]?.trace.filter(t=>t.role==='condition')||[];
  const retain=plan.steps.filter((_,i)=>exclusions[i]?.mode==='include');
  if(retain.length<plan.steps.length&&primary.length){
   const variants=retain.length||plan.baseMode!=='all'?[{name:'仅保留基础池与保留条件',steps:retain}]:[];
   if(plan.steps.length-retain.length>1)exclusions.forEach((step,i)=>{
    if(step.mode==='exclude')variants.push({name:'移除 · '+step.label,steps:plan.steps.filter((_,j)=>j!==i),omit:i});
   });
   for(const v of variants){
    const values=new Map();
    for(const row of primary){
     const filters=row.trace.filter(t=>t.role==='condition');
     const numbers=row.base.filter(n=>filters.every((t,i)=>t.mode==='include'?t.matched.includes(n):
      v.omit===undefined||i===v.omit||!t.matched.includes(n)));
     values.set(row.out.issue,{...row.out,numbers,hit:numbers.includes(row.out.number)});
    }
    candidates.push({name:v.name,plan:v.steps.length||plan.baseMode!=='all'?{...plan,steps:v.steps}:null,values,errors:new Set()});
   }
  }
 }
 const issues=contexts.filter(c=>candidates.every(v=>v.values.has(c.issue))).map(c=>c.issue);
 const common=new Set(issues),matched=primary.filter(r=>common.has(r.out.issue));
 // The comparison order uses only earlier periods. No winners from the
 // chronological holdout are used to choose a rule or adjust a score.
 const split=issues.length>1?Number(issues[Math.floor(issues.length*.8)]):Infinity;
 const reports=candidates.map((s,id)=>{
  const rows=issues.map(issue=>s.values.get(issue));
  return {id,name:s.name,chosen:!!s.chosen,plan:s.plan||null,available:s.values.size,errors:[...s.errors].slice(0,3),
   ...metrics(rows,config,split),alternate:alternate?ledger(rows,alternate):null,periods:rows.map(({issue,number,numbers,hit})=>({issue,number,numbers,hit}))};
 });
 reports.sort((a,b)=>(b.training.rate??-1)-(a.training.rate??-1)||a.id-b.id);
 return {reports,missed:missedDraws(matched,plan),exclusions:exclusionReport(matched,plan),total:contexts.length,common:issues.length,
  split:Number.isFinite(split)?split:null,history:historical,config,otherOdds:alternate?alternate.oddsHundredths/100:null};
}
