import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {legacyFixture} from './fixtures/tenant-database.mjs';
import {migrateLinuxTenancy} from '../lib/tenancy/migration.mjs';
import {precheckLinuxTenancy} from '../lib/tenancy/precheck.mjs';
import {openTenantDatabase} from '../lib/tenancy/database.mjs';
import {IMPLICIT_DEFAULTS} from '../lib/tenancy/defaults.mjs';
import {DEFAULT_HISTORY} from '../lib/legacy-defaults.mjs';
import {forecastSchedule} from '../lib/probability-forecast.mjs';
import {platformStore} from '../lib/tenancy/platform-store.mjs';
import {sessionContext,switchTenant} from '../lib/tenancy/context.mjs';
import {tenantStore} from '../lib/tenancy/store.mjs';
import {schedulerHarness} from './fixtures/implicit-defaults-scheduler.mjs';
import * as legacy from '../lib/legacy-defaults.mjs';
import {DEFAULT_DRAW_SCHEDULE as drawExport} from '../lib/collection-deadline.mjs';
import {DEFAULT_SCHEDULE as collectionExport} from '../lib/schedule.mjs';
import {DEFAULT_CUSTOM_MATERIAL_SCHEDULE as customExport} from '../lib/custom-material-schedule.mjs';
import {DEFAULT_PUSH as pushExport} from '../lib/wecom-push.mjs';
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const keys=IMPLICIT_DEFAULTS.map(row=>row.key);
function clearDefaults(db){for(const key of keys)db.prepare('DELETE FROM settings WHERE key=?').run(key);}
function settings(db,tenant){return new Map((tenant===undefined?db.prepare('SELECT key,value FROM settings').all():db.prepare('SELECT key,value FROM settings WHERE tenant_id=?').all(tenant)).map(r=>[r.key,r.value]));}

test('shared values and existing public exports retain the reviewed legacy defaults exactly',()=>{
  assert.deepEqual(legacy.DEFAULT_HISTORY,{url:'https://2026kj.zkclhb.com:2026/am.html',year:2026,enabled:true});
  assert.deepEqual(legacy.DEFAULT_DRAW_SCHEDULE,{mode:'daily',time:'21:38',interval:1440,enabled:true,timezone:'Asia/Shanghai'});
  assert.deepEqual(legacy.DEFAULT_SCHEDULE,{mode:'interval',time:'16:30',interval:60,enabled:true,timezone:'Asia/Shanghai'});
  assert.deepEqual(legacy.DEFAULT_CUSTOM_MATERIAL_SCHEDULE,{mode:'daily',time:'21:45',interval:60,enabled:true,timezone:'Asia/Shanghai'});
  assert.deepEqual(legacy.DEFAULT_PUSH,{enabled:false,time:'21:40'});
  assert.deepEqual(legacy.DEFAULT_OVERVIEW_DISPLAY,{range:20,chart:'area',showLoss:true});
  assert.deepEqual(legacy.DEFAULT_PROBABILITY_FORECAST_SCHEDULE,{mode:'daily',time:'12:00',enabled:true,timezone:'Asia/Shanghai'});
  assert.ok(readFileSync(new URL('../lib/draw-history.mjs',import.meta.url),'utf8').includes("export {DEFAULT_HISTORY} from './legacy-defaults.mjs'"));
  for(const [actual,expected] of [[drawExport,legacy.DEFAULT_DRAW_SCHEDULE],[collectionExport,legacy.DEFAULT_SCHEDULE],[customExport,legacy.DEFAULT_CUSTOM_MATERIAL_SCHEDULE],[pushExport,legacy.DEFAULT_PUSH]])assert.equal(actual,expected);
});
test('precheck enumerates only missing defaults, validates implicit history DNS and stays readonly',async()=>{
  const f=await legacyFixture();try{
    clearDefaults(f.db);f.db.prepare('INSERT INTO settings VALUES(?,?)').run('drawSchedule','{"enabled":false,"time":"20:11"}');
    f.db.close();const before=hash(f.file),files=readdirSync(f.directory),hosts=[];
    const report=await precheckLinuxTenancy({databasePath:f.file,promoteUser:'admin',lookup:async host=>{hosts.push(host);return [{address:host===new URL(DEFAULT_HISTORY.url).hostname?'10.0.0.1':'93.184.216.34',family:4}];}});
    assert.equal(report.implicitDefaults.length,6);assert.equal(report.implicitDefaults.some(r=>r.key==='drawSchedule'),false);
    for(const key of ['historySource','collectionSchedule','customMaterialSchedule','probabilityForecastSchedule'])assert.equal(report.implicitDefaults.find(r=>r.key===key).enabled,true,key);
    assert.equal(report.implicitDefaults.find(r=>r.key==='wecomPush').enabled,false);
    assert.ok(hosts.includes(new URL(DEFAULT_HISTORY.url).hostname));
    assert.equal(report.urlCheck.findings.find(r=>r.key==='historySource'&&r.implicitDefault).status,'blocked');
    assert.equal(report.readyForMigration,false);assert.equal(hash(f.file),before);assert.deepEqual(readdirSync(f.directory),files);
  }finally{f.close();}
});
test('0010 materializes missing defaults only for default tenant, preserves explicit bytes and old-row hashes',async()=>{
  const f=await legacyFixture();let db;try{
    clearDefaults(f.db);const explicit=' { "enabled": false, "time": "20:11", "mode": "daily", "interval": 1440 } ';
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('drawSchedule',explicit);
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('probabilityForecastRuntime',' { "lastSuccessDate":"2026-12-10", "lastSuccessAt":"2026-12-10T04:00:00.000Z", "retryAt":null } ');
    f.db.prepare('UPDATE sources SET interval=240').run();
    const before=settings(f.db);f.db.close();
    const result=await migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:false});
    db=openTenantDatabase(f.file);assert.equal(result.materializedDefaults.length,6);
    assert.equal(db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get('default','drawSchedule').value,explicit);
    for(const [key,value] of before)assert.equal(settings(db,'default').get(key),value);
    assert.equal(result.hashVerification.settings.count,before.size);assert.equal(result.countsAfter.settings,before.size+6);
    assert.equal(db.prepare('SELECT min_collection_interval FROM tenants WHERE id=?').get('default').min_collection_interval,60);
    assert.equal(settings(db,'default').has('costLedger'),false);
    assert.ok(db.prepare('SELECT name FROM _schema_migrations WHERE name=?').get('0010_materialize_legacy_defaults.sql'));
    for(const row of result.materializedDefaults)assert.deepEqual(JSON.parse(settings(db,'default').get(row.key)),row.defaultValue);
    const token='b'.repeat(64);db.prepare('INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at,view_mode) VALUES(?,?,?,?,?)').run(token,'admin','2099-01-01','2026-12-10','all_read');
    const context=sessionContext(db,token),other=platformStore(db,context).createTenant('empty tenant'),store=tenantStore(db,switchTenant(db,context,other));
    assert.equal(settings(db,other).size,0);
    for(const key of keys.filter(k=>k!=='overviewDisplay'))assert.equal(store.setting(key).enabled,false,key);
    assert.equal(store.setting('historySource').url,undefined);
    assert.equal(forecastSchedule({},Date.parse('2026-12-10T12:00:00+08:00'),store.setting('probabilityForecastSchedule')).due,false);
    assert.equal(settings(db,other).size,0);
  }finally{db?.close();f.close();}
});
test('actual tick schedulers preserve missing-key behavior, retries and dedupe across legacy/default-tenant migration',async()=>{
  const f=await legacyFixture();let db;try{
    clearDefaults(f.db);
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('expectedDrawPeriods',JSON.stringify({'2026-345':{year:2026,issue:'345',date:'2026-12-10'}}));
    const before=settings(f.db);f.db.close();await migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:false});db=openTenantDatabase(f.file);const after=settings(db,'default');
    for(const time of ['11:59','12:00','21:37','21:38','21:45']){
      const at=Date.parse('2026-12-10T'+time+':00+08:00'),old=schedulerHarness(before,at),upgraded=schedulerHarness(after,at);
      await old.tick();await upgraded.tick();assert.equal(JSON.stringify(upgraded.events),JSON.stringify(old.events),time);
      assert.equal(upgraded.events.history.length,time>='21:38'?1:0,time);
      assert.equal(upgraded.events.custom.length,time>='21:45'?1:0,time);
      assert.equal(upgraded.events.crawl.length,time<'21:30'?1:0,time);
      assert.equal(upgraded.stored.has('probabilityForecastCurrent'),time>='12:00',time);
      const firstCounts=JSON.stringify(upgraded.events);await old.tick();await upgraded.tick();
      assert.equal(JSON.stringify(upgraded.events),JSON.stringify(old.events),'second tick '+time);
      assert.equal(JSON.stringify(upgraded.events),firstCounts,'no duplicate jobs '+time);
    }
    const at=Date.parse('2026-12-10T21:45:00+08:00'),old=schedulerHarness(before,at,{historyFailure:true}),upgraded=schedulerHarness(after,at,{historyFailure:true});
    const oldResult=await old.tick(),newResult=await upgraded.tick();assert.equal(newResult.failed,oldResult.failed);assert.equal(JSON.stringify(upgraded.events),JSON.stringify(old.events));
    assert.match((await upgraded.read('drawScheduleState')).error,/mock history unavailable/);
    const paused=new Map(after);paused.set('probabilityForecastSchedule',JSON.stringify({enabled:false,time:'12:00'}));
    const disabled=schedulerHarness(paused,at);await disabled.tick();assert.equal(disabled.stored.has('probabilityForecastCurrent'),false);
    for(const runtime of [{lastSuccessDate:'2026-12-10',lastSuccessAt:'2026-12-10T04:00:00.000Z'},{retryAt:'2026-12-10T14:00:00.000Z'},{closedDate:'2026-12-10'}]){
      const oldData=new Map(before),newData=new Map(after);for(const data of [oldData,newData])data.set('probabilityForecastRuntime',JSON.stringify(runtime));
      const oldRun=schedulerHarness(oldData,at),newRun=schedulerHarness(newData,at);await oldRun.tick();await newRun.tick();
      assert.equal(JSON.stringify(newRun.events),JSON.stringify(oldRun.events));assert.equal(newRun.stored.has('probabilityForecastCurrent'),false);
    }
    const empty=schedulerHarness(new Map(),at,{freshTenant:true});await empty.tick();assert.equal(empty.events.history.length,0);assert.equal(empty.events.custom.length,0);assert.equal(empty.events.crawl.length,0);assert.equal(empty.stored.has('probabilityForecastCurrent'),false);
  }finally{db?.close();f.close();}
});
