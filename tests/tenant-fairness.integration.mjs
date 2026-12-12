import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {renameSync,writeFileSync} from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './fixtures/tenant-database.mjs';import {runTickRound} from '../deploy/tick-driver.mjs';
test('real HTTP five-tenant phased tick: timeout sources yield; four other draws and all cutoffs are timely; atomic sync survives client departure',async()=>{
 const f=await tenantFixture(),clockFile=path.join(f.directory,'clock.txt'),base='http://127.0.0.1:5298',ids=['default','b','c','d','e'];let server,stderr='';
 // Concurrent server reads must see either complete clock value. A truncate/
 // write briefly exposes an empty file and makes the fixture use the real date,
 // falsely expiring otherwise valid simulated task leases.
 const clock=async time=>{const temporary=clockFile+'.next';writeFileSync(temporary,'2026-11-05T'+time+':00+08:00');const until=performance.now()+2000;for(;;){try{renameSync(temporary,clockFile);return;}catch(error){if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(error.code)||performance.now()>=until)throw error;await new Promise(resolve=>setTimeout(resolve,10));}}},put=(tenant,key,value)=>f.db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(tenant,key,JSON.stringify(value));
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function request(body,{signal}={}){const r=await fetch(base+'/api/tick',{method:'POST',headers:{Authorization:'Bearer local-fairness-only','Content-Type':'application/json'},body:JSON.stringify(body),signal});const result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result;}
 try{
  acceptAllStagesForIsolatedTest(f.db);await clock('21:29');f.db.exec("UPDATE sources SET enabled=0; DELETE FROM collection_periods; DELETE FROM settings WHERE key LIKE 'combination%' OR key LIKE 'simulation%' OR key LIKE 'customMaterialPlan:%'");
  for(const id of ids){
   if(id!=='default')f.db.prepare("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES(?,?,'active',?,?)").run(id,id,id,id);
   for(const [key,value] of Object.entries({historySource:{enabled:false},drawSchedule:{enabled:true,mode:'daily',time:'21:38',interval:1440},drawSource:{enabled:true,mode:'json',url:'https://qa-fairness.example/draw/'+id},collectionSchedule:{enabled:true,mode:'interval',interval:60},customMaterialSchedule:{enabled:false},probabilityForecastSchedule:{enabled:false}}))put(id,key,value);
   f.db.prepare('INSERT INTO sources(tenant_id,id,name,kind,year,url,selector,interval,enabled,next_run,created_at,cutoff_time) VALUES(?,?,?,?,2026,?,?,60,1,?,?,?)').run(id,'fair-source','同一栏目【绝杀一尾】','杀尾','https://qa-fairness.example/article/'+id,'auto','2026-11-05T01:00:00.000Z','2026-11-01','21:35');
   put(id,'expectedDrawPeriods',{'2026-350':{year:2026,issue:'350',date:'2026-11-05'}});
   f.db.prepare('UPDATE sources SET tracking_from=? WHERE tenant_id=? AND id=?').run('2026-11-05T00:00:00.000Z',id,'fair-source');
  }
  server=spawn(process.execPath,['--import',pathToFileURL(path.resolve('tests/fixtures/tenant-fairness-transport.mjs')).href,'dist-linux/server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'5298',DATA_DIR:f.directory,MIGRATIONS_DIR:path.resolve('drizzle'),TENANCY_BACKEND_ENABLED:'1',TENANCY_PUBLIC_ORIGIN:'https://fairness-test.example',TENANCY_TRUST_PROXY:'1',COLLECTOR_SERVICE_TOKEN:'local-fairness-only',QA_DATA_DIR:f.directory,QA_CLOCK_FILE:clockFile,QA_FETCH_LOG:path.join(f.directory,'requests.jsonl'),QA_WECOM_LOG:path.join(f.directory,'mock-wecom.jsonl')},stdio:['ignore','pipe','pipe']});server.stdout.on('data',()=>{});server.stderr.on('data',d=>{stderr=(stderr+d).slice(-3000);});
  let ready=false;for(let i=0;i<80;i++){try{const r=await fetch(base);await r.text();if(r.ok){ready=true;break;}}catch{}if(server.exitCode!==null)throw Error(stderr);await wait(100);}assert.ok(ready,stderr);
  const first=[];for(let i=0;i<10;i++)first.push((await request({scope:'plan'})).tenants[0].tenantId);for(const id of ids)assert.equal(first.filter(t=>t===id).length,2);
  // Start a slow source before cutoff; the cooperative 400 ms budget must yield,
  // restore its lease, and not mark the source as a collection error.
  const yielded=await request({tenantId:'default',phase:'normal',budgetMs:400});assert.equal(yielded.failed,0,JSON.stringify(yielded));assert.equal(yielded.tenants[0].yielded,true);assert.equal(f.db.prepare("SELECT error FROM sources WHERE tenant_id='default' AND id='fair-source'").get().error,null);assert.equal(f.db.prepare("SELECT COUNT(*) n FROM jobs WHERE tenant_id='default' AND source_id='fair-source' AND status='error'").get().n,0);
  await clock('21:35');const cutoffStart=performance.now();await runTickRound({tenants:ids.map(tenantId=>({tenantId}))},request,{roundMs:1000,budgetMs:700,deadlinePollMs:30,criticalPollMs:40});assert.ok(performance.now()-cutoffStart<120000);
  for(const id of ids)assert.equal(f.db.prepare('SELECT status FROM collection_periods WHERE tenant_id=? AND source_id=? AND issue=?').get(id,'fair-source','350')?.status,'failed');
  await clock('21:38');const start=performance.now();await runTickRound({tenants:ids.map(tenantId=>({tenantId}))},request,{roundMs:1000,budgetMs:700,deadlinePollMs:30,criticalPollMs:40});
  for(const id of ids.slice(1)){assert.equal(f.db.prepare('SELECT number FROM draws WHERE tenant_id=? AND issue=?').get(id,'350')?.number,17,id);assert.ok(performance.now()-start<120000);}
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM draws WHERE tenant_id='default' AND issue='350'").get().n,0,'client stopped waiting while slow atomic draw continues');
  for(let i=0;i<50&&!f.db.prepare("SELECT 1 FROM draws WHERE tenant_id='default' AND issue='350'").get();i++)await wait(100);
  assert.equal(f.db.prepare("SELECT number FROM draws WHERE tenant_id='default' AND issue='350'").get()?.number,17,'atomic server step finishes after client cancels wait');
 }finally{if(server){server.kill();await new Promise(resolve=>{if(server.exitCode!==null||server.signalCode)return resolve();server.once('exit',resolve);});}f.close();}
});
