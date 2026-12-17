// Use an empty standalone test database with the offline transport fixture.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {readFileSync} from 'node:fs';
const base=process.env.QA_BASE_URL,dir=process.env.QA_DATA_DIR;
if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base)||!dir||dir!==process.env.DATA_DIR||!process.env.QA_WECOM_LOG)throw Error('isolated QA required');
let cookie='';
async function api(route,data,status=200){
 const r=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data?{method:'POST',body:JSON.stringify(data)}:{})});
 const body=await r.json();
 assert.equal(r.status,status,route+' '+(body.error||''));
 if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
 return body;
}
await api('analysis',undefined,401);
await api('analysis/backtest',{},401);
await api('auth/bootstrap',{username:'qa-analysis',name:'测试员',password:crypto.randomUUID()+'Aa9',bootstrapToken:process.env.BOOTSTRAP_ADMIN_TOKEN});
const db=new DatabaseSync(path.join(dir,'observer.sqlite'));
const year=2026,deadline='2026-01-01T13:35:00Z',at='2026-01-01T08:00:00Z',ids=[];
for(const [name,kind,values] of [['测试基础池','号码',[1,2,3,4]],['测试杀一','杀号码',[1]],['测试杀二','杀号码',[2]]]){
 const {id}=await api('source',{name,kind,year,url:'',selector:'auto',enabled:false,interval:60});
 ids.push(id);
 for(let i=1;i<=15;i++){
  const issue=String(i).padStart(3,'0'),pid=crypto.randomUUID();
  if(ids.length===1)db.prepare('INSERT INTO draws(id,year,issue,number,provenance,updated_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(),year,issue,i%4+1,'test',deadline);
  db.prepare('INSERT INTO predictions(id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen) VALUES (?,?,?,?,?,?,?,?,?)')
   .run(pid,id,year,issue,kind,'sample',JSON.stringify({valid:true,values}),at,at);
  db.prepare('INSERT INTO collection_periods(id,source_id,year,issue,deadline_at,status,reason,finalized_at) VALUES(?,?,?,?,?,?,?,?)')
   .run(crypto.randomUUID(),id,year,issue,deadline,'collected','test',deadline);
  if(i===1)db.prepare('INSERT INTO revisions(id,prediction_id,raw,created_at,change_type,metadata,version) VALUES(?,?,?,?,?,?,?)')
   .run(crypto.randomUUID(),pid,'test',deadline,'prediction',JSON.stringify({afterDraw:true}),1);
 }
}
const before=db.prepare('PRAGMA data_version').get().data_version;
const meta=await api('analysis');assert.equal(meta.sources.length,3);
const ranking=await api('analysis?mode=ranking');
assert.equal(ranking.ranking[0].edits,1);assert.equal(ranking.ranking[0].strict.n,15);
const plan={baseMode:'source',baseSourceId:ids[0],steps:ids.slice(1).map(sourceId=>({type:'source',sourceId,mode:'exclude'}))};
const result=await api('analysis/backtest',{year,plan});assert.equal(result.common,15);assert.equal(result.exclusions.length,2);
assert.equal(db.prepare('PRAGMA data_version').get().data_version,before);
const saved=await api('combinations/save',result.reports.find(r=>!r.id).plan);
assert.equal(saved.plan.push.enabled,false);assert.equal(saved.plan.calculation.enabled,false);
const rerun=await api('analysis/backtest',{year,planId:saved.plan.id});
assert.deepEqual(rerun.reports,result.reports);
assert.equal((await api('analysis')).plans.find(r=>r.id===saved.plan.id).hasExclusions,true);
assert.ok(result.missed.length>0);
for(const r of result.reports){
 assert.deepEqual(r.periods.map(p=>p.issue),r.simulation.entries.map(e=>e.issue));
 assert.equal(r.simulation.entries.at(-1).balance,r.simulation.balanceCents);
}
const second=await api('combinations/save',{...plan,year,name:'测试对照',steps:plan.steps.slice(0,1)});
const comparison=await api('analysis/backtest',{year,planId:saved.plan.id,compare:[second.plan.id]});
assert.equal(comparison.reports.filter(r=>r.chosen).length,2);
assert.equal(comparison.common,15);
assert.equal(readFileSync(process.env.QA_WECOM_LOG,'utf8'),'');db.close();
console.log('PASS analysis authentication, original archive, read-only comparison, separate save and replay, no messages');
