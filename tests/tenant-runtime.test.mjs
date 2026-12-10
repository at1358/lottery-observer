import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './fixtures/tenant-database.mjs';
import {digest} from '../lib/password.mjs';

test('actual runtime adapter requires context, scopes JOINs, prevents statement reuse and enforces composite foreign keys',async()=>{
 const f=await tenantFixture();try{
  acceptAllStagesForIsolatedTest(f.db);
  f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now')");
  f.db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id) VALUES(?,?,?,?,?,1,?,?,?,?)').run('b-admin','b_admin','B',f.hash,'admin','now','tenant','b','builtin:admin');
  f.db.exec("INSERT INTO sources(tenant_id,id,name,kind,year,created_at) VALUES('b','foreign-b','B-secret','号码',2026,'now')");
  const tokens={a:randomBytes(32).toString('hex'),b:randomBytes(32).toString('hex')};
  for(const [key,user] of [['a','a'],['b','b-admin']])f.db.prepare('INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at,auth_revision,view_mode) VALUES(?,?,?,?,1,?)').run(await digest(tokens[key]),user,'2099-01-01','now','tenant_read');
  const source=`import assert from 'node:assert/strict';
import {env} from ${JSON.stringify(pathToFileURL(path.resolve('lib/runtime-node.mjs')).href)};
const tokens=JSON.parse(process.env.LOCAL_TEST_TOKENS);
const storage=globalThis[Symbol.for('period-observer.socket-context')];
const invoke=(user,callback)=>storage.run({remoteAddress:'127.0.0.1',tlsVerified:true},()=>env.tenancy.protect(new Request('https://tenant-test.example/api/folders/save',{method:'POST',headers:{cookie:'observer_session='+tokens[user],'Content-Type':'application/json'},body:'{}'}),callback));
assert.throws(()=>env.DB.prepare('SELECT * FROM sources'),e=>e.status===403);
let statement;
let response=await invoke('a',async()=>{
 assert.equal(env.tenancy.maintenanceTenant(),'default');
 const rows=await env.DB.prepare('SELECT p.*,s.name FROM predictions p JOIN sources s ON p.source_id=s.id').all();assert.ok(rows.results.every(r=>r.tenant_id==='default'));
 statement=env.DB.prepare('SELECT * FROM sources');return Response.json({ok:true});
});assert.equal(response.status,200);
response=await invoke('b',async()=>{assert.equal(env.tenancy.maintenanceTenant(),'b');await statement.all();return Response.json({bad:true});});assert.equal(response.status,403);
response=await storage.run({remoteAddress:'127.0.0.1',tlsVerified:true},()=>env.tenancy.protect(new Request('https://tenant-test.example/api/state?view=sources',{headers:{cookie:'observer_session='+tokens.a}}),async()=>{assert.throws(()=>env.tenancy.maintenanceTenant(),e=>e.status===403);return Response.json({});}));assert.equal(response.status,200);
response=await invoke('a',async()=>{try{await env.DB.prepare('INSERT INTO snapshots(id,source_id,html,created_at) VALUES(?,?,?,?)').bind('invalid','foreign-b','x','now').run();assert.fail('foreign key must reject');}catch(error){assert.match(error.message,/FOREIGN KEY/);}return Response.json({foreignKeyEnforced:true});});assert.equal(response.status,200);assert.equal((await response.json()).foreignKeyEnforced,true);
console.log('PASS actual runtime context, JOIN scope, statement ownership, foreign_keys and cross-tenant FK rejection');`;
  const r=spawnSync(process.execPath,['--input-type=module','-e',source],{env:{...process.env,DATA_DIR:f.directory,TENANCY_BACKEND_ENABLED:'1',TENANCY_PUBLIC_ORIGIN:'https://tenant-test.example',LOCAL_TEST_TOKENS:JSON.stringify(tokens)},encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/PASS actual runtime/);assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM snapshots WHERE id='invalid'").get().n,0);
 }finally{f.close();}
});
