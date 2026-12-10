import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {legacyFixture,tenantFixture} from './fixtures/tenant-database.mjs';
import {precheckLinuxTenancy} from '../lib/tenancy/precheck.mjs';
import {migrateLinuxTenancy} from '../lib/tenancy/migration.mjs';
import {hashTable,HASH_BATCH_BYTES} from '../lib/tenancy/table-hash.mjs';
import {encryptArchiveFile,decryptArchive} from '../lib/tenancy/archive.mjs';
import {openTenantDatabase} from '../lib/tenancy/database.mjs';
import {sessionContext} from '../lib/tenancy/context.mjs';
import {tenantStore} from '../lib/tenancy/store.mjs';
import {platformStore} from '../lib/tenancy/platform-store.mjs';
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const lookup=async host=>[{address:host==='private.example.com'?'10.0.0.1':'93.184.216.34',family:4}];
test('readonly precheck reports all requested findings without DB, backup, lock, sidecar or credential output',async()=>{
  const f=await legacyFixture();try{
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('unknown:test','{}');
    f.db.prepare('UPDATE sources SET folder_id=?,url=?').run('missing-folder','http://private.example.com/secret?token=do-not-print');
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('drawSource',JSON.stringify({url:'http://127.0.0.1/admin',socketUrl:'wss://private.example.com/live'}));
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('drawSocket',JSON.stringify({socketUrl:'wss://public.example.com/live',frameUrl:'https://public.example.com/frame'}));
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('wecomPush',JSON.stringify({webhook:'https://evil.example.com/cgi-bin/webhook/send?key=do-not-print'}));
    f.db.close();const before=digest(f.file),names=readdirSync(f.directory);
    const report=await precheckLinuxTenancy({databasePath:f.file,promoteUser:'admin',lookup});
    assert.equal(report.databaseBytes,statSync(f.file).size);assert.equal(report.counts.predictions,2);assert.deepEqual(report.unknownSettings,['unknown:test']);
    assert.equal(report.orphans[0].count,1);assert.equal(report.urlCheck.findings.length,4);assert.equal(report.urlCheck.findings.find(r=>r.purpose==='draw-websocket').status,'blocked');assert.equal(report.readyForMigration,false);
    assert.equal(JSON.stringify(report).includes('do-not-print'),false);assert.equal(report.promotedAccount.username,'admin');
    assert.equal(digest(f.file),before);assert.deepEqual(readdirSync(f.directory),names);
    const readonly=openTenantDatabase(f.file,{readOnly:true,immutable:true});try{assert.throws(()=>readonly.exec('DELETE FROM sources'),/readonly|read-only/i);}finally{readonly.close();}
  }finally{f.close();}
});
test('precheck CLI needs no TTY, password or backup directory and returns structural/DNS issues as JSON',async()=>{
  const f=await legacyFixture();try{
    f.db.exec('PRAGMA journal_mode=WAL');
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('historySource',JSON.stringify({enabled:false}));
    f.db.prepare('UPDATE sources SET url=?').run('http://127.0.0.1/');f.db.close();
    const result=spawnSync(process.execPath,['deploy/migrate-linux-tenancy.mjs','--database',f.file,'--promote-user','admin','--precheck'],{encoding:'utf8'});
    assert.equal(result.status,2,result.stderr);const report=JSON.parse(result.stdout);assert.equal(report.mode,'precheck');assert.equal(report.urlCheck.findings[0].status,'blocked');
    assert.deepEqual(readdirSync(f.directory),['observer.sqlite']);
    writeFileSync(f.file+'-wal','');await assert.rejects(precheckLinuxTenancy({databasePath:f.file,promoteUser:'admin',lookup}),/WAL/);
  }finally{f.close();}
});
test('promote-user really selects a different enabled administrator; disabled or non-admin is refused',async()=>{
  const f=await legacyFixture();try{
    f.db.prepare('UPDATE app_users SET enabled=0 WHERE id=?').run('admin');
    f.db.prepare('UPDATE sources SET interval=240').run();
    f.db.prepare("UPDATE settings SET value=? WHERE key='collectionSchedule'").run(JSON.stringify({mode:'interval',interval:120,enabled:true}));
    f.db.close();const options={databasePath:f.file,backupDirectory:f.directory,backupPassphrase:f.password,dryRun:false};
    await assert.rejects(migrateLinuxTenancy({...options,promoteUser:'admin'}),/未启用/);
    await assert.rejects(migrateLinuxTenancy({...options,promoteUser:'viewer'}),/不是管理员/);
    const result=await migrateLinuxTenancy({...options,promoteUser:'tenantadmin'});assert.equal(result.promotedUser,'tenantadmin');
    const db=openTenantDatabase(f.file);try{assert.equal(db.prepare("SELECT user_kind FROM app_users WHERE id='a'").get().user_kind,'platform_admin');assert.equal(db.prepare("SELECT user_kind FROM app_users WHERE id='admin'").get().user_kind,'tenant');assert.equal(db.prepare('SELECT min_collection_interval FROM tenants').get().min_collection_interval,120);}finally{db.close();}
  }finally{f.close();}
});
test('batched hashes preserve minimum rowid, binary text, large values and detect byte changes',async()=>{
  const f=await legacyFixture();try{
    f.db.prepare('UPDATE snapshots SET html=CAST(? AS TEXT),rowid=?').run(Buffer.from([0x61,0xff,0x62]),-9223372036854775808n);
    f.db.prepare('INSERT INTO snapshots(id,source_id,html,created_at) VALUES(?,?,?,?)').run('large','source-a','z'.repeat(HASH_BATCH_BYTES*3),'2026-12-10');
    const before=hashTable(f.db,'snapshots');assert.equal(before.count,2);assert.ok(before.maxBatchBytes<=HASH_BATCH_BYTES);
    f.db.close();const result=await migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:false});
    assert.equal(result.hashVerification.snapshots.sha256,before.sha256);
    const db=openTenantDatabase(f.file);try{db.prepare('UPDATE snapshots SET html=? WHERE id=? AND tenant_id=?').run('z'.repeat(HASH_BATCH_BYTES*3-1)+'a','large','default');assert.notEqual(hashTable(db,'snapshots',{tenantId:'default'}).sha256,before.sha256);}finally{db.close();}
  }finally{f.close();}
});
test('streamed archive retains format, authenticates data and refuses overwrite',async()=>{
  const f=await legacyFixture();try{
    const target=path.join(f.directory,'stream.obsenc');await encryptArchiveFile(f.file,target,f.password);
    assert.deepEqual(decryptArchive(readFileSync(target),f.password),readFileSync(f.file));const before=digest(target);
    await assert.rejects(encryptArchiveFile(f.file,target,f.password),/EEXIST/);assert.equal(digest(target),before);
    const corrupted=readFileSync(target);corrupted[corrupted.length-1]^=1;assert.throws(()=>decryptArchive(corrupted,f.password),/损坏/);
  }finally{f.close();}
});
test('quota-only edit preserves sessions; summaries exclude soft-deleted data; every connection enforces tenant foreign keys',async()=>{
  const f=await tenantFixture();try{
    const token=f.session('a'),context=sessionContext(f.db,token),store=tenantStore(f.db,context),platform=platformStore(f.db,sessionContext(f.db,f.session('admin','all_read')));
    platform.setTenant('default',{quotas:{max_sources:2}});assert.equal(store.list('sources').length,1);
    assert.equal(platform.summary('predictions').total,1);
    store.update('sources','source-a',{deleted_batch:'trash-a'});assert.equal(platform.summary('predictions').total,0);assert.equal(platform.summary('sources').total,0);
    const otherTenant=platform.createTenant('另一个租户');f.db.prepare('INSERT INTO sources(tenant_id,id,name,kind,year,created_at) VALUES(?,?,?,?,?,?)').run(otherTenant,'foreign-source','另租户来源','号码',2026,'2026-12-10');
    const other=openTenantDatabase(f.file);try{assert.equal(other.prepare('PRAGMA foreign_keys').get().foreign_keys,1);assert.throws(()=>other.prepare('INSERT INTO snapshots(tenant_id,id,source_id,html,created_at) VALUES(?,?,?,?,?)').run('default','invalid','foreign-source','test','2026-12-10'),/FOREIGN KEY/);}finally{other.close();}
    platform.setTenant('default',{status:'disabled'});assert.throws(()=>store.list('sources'),e=>e.status===401);
  }finally{f.close();}
});
