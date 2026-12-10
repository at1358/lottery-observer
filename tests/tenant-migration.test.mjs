import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {legacyFixture,tenantFixture} from './fixtures/tenant-database.mjs';
import {migrateLinuxTenancy} from '../lib/tenancy/migration.mjs';
import {PRIVATE_TABLES} from '../lib/tenancy/tables.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {decryptArchive} from '../lib/tenancy/archive.mjs';
function backupDatabase(f,file){const decoded=path.join(f.directory,'decoded-'+Date.now()+'.sqlite');writeFileSync(decoded,decryptArchive(readFileSync(file),f.password),{mode:0o600});return new DatabaseSync(decoded);}

test('0009 preserves all default tenant values, originals, rowids and hashes; promotes only admin and logs out Android/browser',async()=>{
  const f=await tenantFixture();try{
    assert.ok(PRIVATE_TABLES.every(t=>f.migration.counts[t]>0));
    assert.deepEqual(f.db.prepare('SELECT username,user_kind,tenant_id,template_id FROM app_users ORDER BY username').all().map(r=>({...r})),[
      {username:'admin',user_kind:'platform_admin',tenant_id:null,template_id:null},
      {username:'operator',user_kind:'tenant',tenant_id:'default',template_id:'builtin:operator'},
      {username:'tenantadmin',user_kind:'tenant',tenant_id:'default',template_id:'builtin:admin'},
      {username:'viewer',user_kind:'tenant',tenant_id:'default',template_id:'builtin:viewer'},
    ]);
    assert.ok(f.db.prepare('SELECT password_hash FROM app_users').all().every(r=>r.password_hash===f.hash));
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM app_sessions').get().n,0);
    assert.equal(f.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
    await assert.rejects(migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',dryRun:false}),/重复/);
    assert.equal(readFileSync(f.migration.backupPath).includes(Buffer.from('SQLite format 3')),false);
    assert.throws(()=>decryptArchive(readFileSync(f.migration.backupPath),'incorrect-passphrase'),/口令/);
    const backup=backupDatabase(f,f.migration.backupPath);assert.equal(backup.prepare('SELECT count(*) n FROM app_sessions').get().n,2);assert.equal(backup.prepare("SELECT name FROM sqlite_master WHERE name='tenants'").get(),undefined);backup.close();
  }finally{f.close();}
});
test('dry run migrates a disposable copy; original and recoverable pre-upgrade snapshot stay at 0008',async()=>{
  const f=await legacyFixture();try{
    f.db.close();const r=await migrateLinuxTenancy({databasePath:f.file,backupDirectory:path.join(f.directory,'backups'),promoteUser:'admin',backupPassphrase:f.password,dryRun:true});
    for(const db of [new DatabaseSync(f.file),backupDatabase(f,r.backupPath)]){assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='tenants'").get(),undefined);assert.equal(db.prepare('SELECT count(*) n FROM app_sessions').get().n,2);db.close();}
    assert.equal(r.counts.predictions,2);
  }finally{f.close();}
});
test('preflight refuses unknown settings and orphan evidence without deleting or changing it',async()=>{
  const f=await legacyFixture();try{
    f.db.prepare('INSERT INTO settings VALUES(?,?)').run('unknown-private', '{}');
    const options={databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',dryRun:false};
    await assert.rejects(migrateLinuxTenancy(options),/未登记/);
    f.db.prepare('DELETE FROM settings WHERE key=?').run('unknown-private');
    f.db.prepare('UPDATE sources SET folder_id=?').run('missing');
    await assert.rejects(migrateLinuxTenancy(options),/孤立/);
    assert.equal(f.db.prepare('SELECT folder_id FROM sources').get().folder_id,'missing');
    assert.equal(f.db.prepare("SELECT name FROM sqlite_master WHERE name='tenants'").get(),undefined);
  }finally{f.close();}
});
test('an error after transaction begins rolls back schema and data atomically',async()=>{
  const f=await legacyFixture();try{
    f.db.exec('CREATE TABLE role_templates(dummy TEXT)');
    await assert.rejects(migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:false}),/already exists/);
    assert.equal(f.db.prepare("SELECT name FROM sqlite_master WHERE name='tenants'").get(),undefined);
    assert.equal(f.db.prepare('SELECT count(*) n FROM app_sessions').get().n,2);
    assert.equal(f.db.prepare('SELECT raw FROM predictions').get().raw,'001期：原文\n【01.02】');
  }finally{f.close();}
});
