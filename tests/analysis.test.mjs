import test from 'node:test';
import assert from 'node:assert/strict';
import {rankArchives,comparePlans,researchPlan} from '../lib/analysis.mjs';
const year=2026,at='2026-01-01T08:00:00Z',deadline='2026-01-01T13:35:00Z';
const parsed=values=>({valid:true,values});
function fixture(numbers){
 const sources=['base','a','b'].map(id=>({year,id,name:id,kind:id==='base'?'号码':'杀号码'}));
 const draws=numbers.map((number,i)=>({year,issue:String(i+1).padStart(3,'0'),number}));
 const predictions=draws.flatMap(d=>sources.map(s=>({source_id:s.id,kind:s.kind,year,issue:d.issue,first_seen:at,
  parsed:parsed(s.id==='base'?[1,2,3,4]:s.id==='a'?[1,2]:[2,3])})));
 const periods=predictions.map(r=>({...r,deadline_at:deadline,status:'collected'}));
 return {year,draws,predictions,periods,sources,rules:{}};
}
const plan=(ids=['a','b'])=>researchPlan({baseMode:'source',baseSourceId:'base',steps:ids.map(sourceId=>({type:'source',sourceId,mode:'auto'}))},year);
test('archive uses first complete and rejects late, missing, backfilled and manually edited data',()=>{
 const data=fixture([1,2,3,4,5,6,7,8,9,10,11]);
 const p=data.predictions.filter(r=>r.source_id==='base');
 Object.assign(p[0],{latest_parsed:parsed([49]),edits:2});
 Object.assign(p[1],{parsed:{valid:false},first_complete_kind:'号码',first_complete_raw:'ok',first_complete_parsed:parsed([2]),first_complete_seen_at:at});
 p[2].first_seen=deadline;p[3].historical=1;p[4].changed=2;
 data.periods[15].status='failed';data.draws[6].drawn_at=at;
 data.periods[21].deadline_at='2026-01-01T07:59:00Z';
 data.periods[24].deadline_at='2026-01-01T14:00:00Z';p[8].first_seen='2026-01-01T13:36:00Z';
 data.periods.splice(27,1);
 const r=rankArchives(data).find(r=>r.id==='base');
 assert.equal(r.all.n,10);assert.equal(r.strict.n,3);assert.equal(r.strict.hits,2);assert.equal(r.edits,2);
 assert.equal(r.missing,1);assert.equal(r.recent[0].n,2);assert.ok(Math.abs(r.theory-3/49)<1e-12);
 assert.ok(Math.abs(rankArchives(data).find(r=>r.id==='a').theory-47/49)<1e-12);
});
test('overlapping kills count once for uniquely recoverable hits; chronological holdout',()=>{
 const r=comparePlans(fixture([1,2,3,4,4]),{},[plan()]);
 assert.equal(r.common,5);assert.equal(r.split,5);
 const x=r.exclusions[0];assert.equal(x.killed,2);assert.equal(x.rescued,1);
 assert.equal(x.unique,1);assert.equal(x.overlap,1);assert.equal(x.without.hits,3);assert.equal(x.solo.hits,3);
 const s=r.reports.find(s=>!s.id);assert.equal(s.misses,3);assert.equal(s.training.hits,1);assert.equal(s.validation.hits,1);
 assert.equal(s.simulation.drawdown,3000);assert.equal(s.simulation.profitCents,89000);
 assert.equal(s.simulation.lossRun,3);assert.equal(s.simulation.breakEven,1/47);
 assert.equal(s.plan.push.enabled,false);assert.equal(s.plan.calculation.enabled,false);
});
test('missing and pending excluded across plans, empty sample has no rate',()=>{
 const d=fixture([1,2,3]);d.draws[2].number=null;d.periods[1].status='failed';
 const r=comparePlans(d,{},[plan([]),plan(['a'])]);assert.equal(r.common,1);assert.equal(r.split,null);
 assert.equal(r.reports[0].available,2);
 const empty=comparePlans(d,{from:3},[plan()]);assert.equal(empty.reports[0].rate,null);
 assert.throws(()=>comparePlans(d,{stake:'0.001'},[plan()]));
});
test('custom archive requires evidence, historical mode can use reconstruction',()=>{
 const d=fixture([1,2]),id=crypto.randomUUID();
 d.materials=[{id,year,name:'self',kind:'杀号码'}];
 d.records=d.draws.map(draw=>({materialId:id,year,issue:draw.issue,first_seen:at,wasBacktest:draw.issue==='001',kind:'杀号码',parsed:parsed([1])}));
 const p=researchPlan({steps:[{type:'custom',materialId:id,mode:'auto'}]},year);
 assert.equal(comparePlans(d,{},[p]).common,1);assert.equal(comparePlans(d,{history:true},[p]).common,2);
});
test('score alternatives use the same ordered scores; changing last draw cannot select the rule',()=>{
 const d=fixture([1,2,3,4,5]),p=researchPlan({algorithm:'score15',steps:d.sources.map(s=>({type:'source',sourceId:s.id,mode:'auto'}))},year);
 const a=comparePlans(d,{},[p]);d.draws[4].number=49;
 const b=comparePlans(d,{},[p]);
 assert.deepEqual(a.reports.map(r=>r.id),b.reports.map(r=>r.id));
 assert.deepEqual(a.reports.map(r=>r.periods.at(-1).numbers),b.reports.map(r=>r.periods.at(-1).numbers));
 assert.deepEqual(a.reports.map(r=>r.average).sort((a,b)=>a-b),[5,10,15,20,24,36]);
 assert.equal(a.reports.filter(v=>v.plan).length,1);
});
test('gross 47x returns 470 less 200; zero candidate pool is not charged',()=>{
 const d=fixture([1]);d.predictions[0].parsed=parsed(Array.from({length:20},(_,i)=>i+1));
 const r=comparePlans(d,{otherOdds:45},[plan([])]).reports[0];assert.equal(r.alternate.profitCents,25000);
 assert.equal(r.simulation.profitCents,27000);assert.equal(r.simulation.balanceCents,227000);
 d.predictions[0].parsed=parsed([1]);
 const e=comparePlans(d,{},[plan(['a'])]).reports.find(r=>r.id===0);
 assert.equal(e.rate,0);assert.equal(e.simulation.hitRate,null);assert.equal(e.simulation.totalStakeCents,0);
});
