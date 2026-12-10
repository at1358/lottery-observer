import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {checkTenantSources,checkTenantBoundaries,unscopedPrivateAliases} from '../scripts/check-tenant-boundaries.mjs';
test('static boundary guard rejects unscoped private queries and new raw SQL outside data repositories',()=>{
  assert.deepEqual(checkTenantBoundaries(),[]);
  assert.equal(checkTenantSources({'store.mjs':"db.prepare('SELECT * FROM sources WHERE id=?')"}).length,1);
  assert.equal(checkTenantSources({'business.mjs':"db.prepare('SELECT * FROM sources WHERE tenant_id=?')"}).length,1);
});
test('boundary lint detects an unscoped JOIN side or nested alias even if another alias is tenant-scoped',()=>{
 assert.deepEqual(unscopedPrivateAliases('SELECT p.id FROM predictions p JOIN sources s ON s.id=p.source_id WHERE p.tenant_id=?'),['s']);
 assert.deepEqual(unscopedPrivateAliases('SELECT p.id FROM predictions p WHERE p.tenant_id=? AND EXISTS(SELECT 1 FROM sources s WHERE s.id=p.source_id)'),['s']);
 assert.deepEqual(unscopedPrivateAliases('SELECT p.id FROM predictions p JOIN sources s ON s.id=p.source_id WHERE p.tenant_id=? AND s.tenant_id=?'),[]);
 assert.ok(checkTenantSources({'store.mjs':"db.prepare('SELECT p.id FROM predictions p JOIN sources s ON p.source_id=s.id WHERE p.tenant_id=?')"}).length);
});
test('legacy Node adapter refuses migrated databases before any legacy SQL can read tenant data',async()=>{
  const f=await tenantFixture();try{
    const code=`import {env} from ${JSON.stringify(pathToFileURL(path.resolve('lib/runtime-node.mjs')).href)};try{await env.DB.prepare('SELECT * FROM sources').all();process.exitCode=2;}catch(e){if(e.status!==503)throw e;console.log('blocked');}`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,DATA_DIR:f.directory},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/blocked/);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM sources').get().n,1);
  }finally{f.close();}
});
test('an already-open legacy connection also refuses data immediately after an offline schema upgrade',()=>{
  const code=`import {legacyFixture} from ${JSON.stringify(new URL('./fixtures/tenant-database.mjs',import.meta.url).href)};
    import {migrateLinuxTenancy} from ${JSON.stringify(new URL('../lib/tenancy/migration.mjs',import.meta.url).href)};
    const f=await legacyFixture();f.db.close();process.env.DATA_DIR=f.directory;
    const {env}=await import(${JSON.stringify(new URL('../lib/runtime-node.mjs',import.meta.url).href)});
    await env.DB.prepare('SELECT id FROM sources').all();
    await migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:false});
    try{await env.DB.prepare('SELECT * FROM sources').all();process.exitCode=2;}catch(e){if(e.status!==503)throw e;console.log('blocked-cached');}finally{f.close();}`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/blocked-cached/);
});
