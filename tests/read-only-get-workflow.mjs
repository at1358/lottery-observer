// Local isolated HTTP regression: GET never performs maintenance writes.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {parsePrediction} from '../lib/domain.mjs';
import {firstCompleteObservation} from '../lib/complete-prediction.mjs';
const base=process.env.QA_BASE_URL;
if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base||'')||!process.env.QA_CLOCK_FILE||!process.env.QA_DATA_DIR)throw Error('Isolated localhost QA required');
let cookie='';
async function api(route,data){const r=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),value=await r.json();assert.equal(r.status,200,route+':'+JSON.stringify(value));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return value;}
const previousClock=readFileSync(process.env.QA_CLOCK_FILE,'utf8');
writeFileSync(process.env.QA_CLOCK_FILE,'2077-01-02T22:00:00+08:00');
const db=new DatabaseSync(path.join(process.env.QA_DATA_DIR,'observer.sqlite'));
const get=k=>JSON.parse(db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value||'null'),put=(k,v)=>db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,JSON.stringify(v));
try{
  await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
  const source=await api('source',{name:'QA GET不写库',url:'',kind:'杀尾',year:2077,enabled:false,interval:60});
  await api('crawl',{id:source.id,text:'001期绝杀一尾【1尾】'});
  const prediction=db.prepare('SELECT * FROM predictions WHERE source_id=?').get(source.id),raw='001期绝杀一尾【？】',complete='001期绝杀一尾【1尾】';
  const combo=(await api('combinations/save',{name:'QA GET组合',year:2077,baseMode:'manual',baseNumbers:[1,2],steps:[],targetMode:'fixed',fixedIssue:'001',calculation:{enabled:false,refreshSources:false},push:{enabled:false}})).plan;
  const sim=(await api('simulations/save',{name:'QA GET模拟',combinationId:combo.id,year:2077,initialCapital:'2000',stakePerNumber:'10',odds:'47',selectionMode:'all',schedule:{enabled:false,time:'21:50'}})).plan;
  const config=(await api('cost-ledger')).config;
  await api('cost-ledger/settings',{revision:config.revision,initialCapital:'2000',defaultOdds:'47'});
  await api('cost-ledger/entry',{year:2077,issue:1,numbers:'01各10',odds:'47'});
  // Simulate a legacy database needing repair, without any API performing it.
  db.prepare('UPDATE predictions SET raw=?,parsed=?,first_seen=?,last_seen=?,latest_raw=?,latest_parsed=?,latest_kind=?,latest_version=0,first_complete_raw=NULL,first_complete_parsed=NULL,first_complete_kind=NULL,first_complete_seen_at=NULL WHERE id=?')
    .run(raw,JSON.stringify(parsePrediction(raw,'杀尾')),'2077-01-01T00:00:00.000Z','2077-01-01T01:00:00.000Z',complete,JSON.stringify(parsePrediction(complete,'杀尾')),'杀尾',prediction.id);
  const expectedComplete=firstCompleteObservation(db.prepare('SELECT * FROM predictions WHERE id=?').get(prediction.id));
  db.prepare('INSERT INTO draws(id,year,issue,number,draw_date,drawn_at,provenance,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),2077,'001',2,'2077-01-01','2077-01-01T13:38:00.000Z','local-fixture','2077-01-01T13:40:00.000Z');
  db.prepare('UPDATE sources SET enabled=0').run();
  db.prepare('UPDATE sources SET enabled=1,tracking_from=?,cutoff_time=? WHERE id=?').run('2077-01-01','21:35',source.id);
  put('expectedDrawPeriods',{'2077-002':{year:2077,issue:'002',date:'2077-01-02'}});
  for(const row of db.prepare("SELECT key,value FROM settings WHERE key LIKE 'combinationPlan:%' OR key LIKE 'simulationPlan:%' OR key LIKE 'sourceAlertRule:%'").all()){
    const v=JSON.parse(row.value);if(v.calculation)v.calculation.enabled=false;if(v.push)v.push.enabled=false;if(v.schedule)v.schedule.enabled=false;v.enabled=false;put(row.key,v);
  }
  for(const key of ['collectionSchedule','drawSchedule','historySource','wecomPush','customMaterialSchedule'])put(key,{...(get(key)||{}),enabled:false});
  put('simulationRows:'+sim.id,{rows:[],stats:null,engineVersion:1});
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  const snapshot=()=>tables.map(table=>[table,db.prepare('SELECT rowid,* FROM "'+table+'" ORDER BY rowid').all()]);
  const before=snapshot();
  const routes=['state?source='+source.id,'state?view=ranking','history?id='+prediction.id,'wecom','source-alerts','custom-materials','combinations?plan='+combo.id,'simulations?plan='+sim.id,'simulations/candidates?combination='+combo.id,'cost-ledger','number-reference?year=2077','users','backup','source-definition?source='+source.id+'&year=2077'];
  for(const route of routes){await api(route);assert.deepEqual(snapshot(),before,'GET wrote to database: '+route);}
  const previewSim=await api('simulations?plan='+sim.id),previewCost=await api('cost-ledger');
  const tick=await api('tick',{});assert.equal(tick.simulationRepairs.failed,0);assert.ok(tick.simulationRepairs.checked>=1);
  const after=db.prepare('SELECT * FROM predictions WHERE id=?').get(prediction.id);
  assert.equal(after.raw,raw);assert.equal(after.first_seen,'2077-01-01T00:00:00.000Z');assert.equal(after.first_complete_raw,expectedComplete.raw);assert.equal(after.first_complete_seen_at,expectedComplete.at);
  assert.equal(db.prepare('SELECT status FROM collection_periods WHERE source_id=? AND issue=?').get(source.id,'002').status,'failed');
  assert.deepEqual(get('simulationRows:'+sim.id).stats,previewSim.stats);assert.deepEqual(get('costLedgerResult').stats,previewCost.stats);
  const finalized=await api('state?source='+source.id);assert.equal(finalized.rows.find(r=>r.issue==='001').verdict.status,'win');assert.equal(finalized.rows.find(r=>r.issue==='002').verdict.status,'collection_failed');
  console.log('PASS: 14 real GET routes leave all tables unchanged; tick preserves original evidence, repairs legacy first-complete history, finalizes cutoff, and persists identical simulation/cost results without enabling paused jobs.');
}finally{db.close();writeFileSync(process.env.QA_CLOCK_FILE,previousClock);}
