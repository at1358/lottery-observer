import test from 'node:test';import assert from 'node:assert/strict';
import {tenantFixture} from './fixtures/tenant-database.mjs';import {createTickCoordinator,TICK_LEASE,TICK_STATE} from '../lib/tenancy/tick-coordinator.mjs';
import {prepareTenantStatement,currentTenantRequest} from '../lib/tenancy/request-context.mjs';import {contextIdentity,validateContext} from '../lib/tenancy/context.mjs';import {maintainPlatform} from '../lib/tenancy/platform-maintenance.mjs';
test('concurrent all-tenant ticks lease each tenant once, preserve contexts, reject expired capabilities and isolate failure/retry',async()=>{
 const f=await tenantFixture();try{
  f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now'),('disabled','C','disabled','now','now')");
  const runner=createTickCoordinator(f.db),calls={default:0,b:0};let release;const barrier=new Promise(resolve=>{release=resolve;});
  const run=async id=>{calls[id]++;assert.equal(contextIdentity(f.db,currentTenantRequest().context).tenantId,id);await barrier;
   const q=prepareTenantStatement(f.db,"INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",['scheduledTestResult',JSON.stringify({owner:id})]);f.db.prepare(q.sql).run(...q.args);return Response.json({success:1,failed:0,remaining:0});};
  const a=runner.run({run}),b=runner.run({run});release();const results=await Promise.all([a,b]);assert.deepEqual(calls,{default:1,b:1});assert.equal(results.reduce((n,r)=>n+r.success,0),2);
  for(const id of Object.keys(calls))assert.equal(JSON.parse(f.db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(id,'scheduledTestResult').value).owner,id);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM settings WHERE key=?').get(TICK_LEASE).n,0);
  const failed=await runner.run({run:async id=>{if(id==='default')throw Error('synthetic tenant failure');return Response.json({success:2});}});assert.equal(failed.failed,1);assert.equal(failed.success,2);assert.equal(JSON.parse(f.db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get('default',TICK_STATE).value).status,'failed');
  const retried=[];await runner.run({run:async id=>{retried.push(id);return Response.json({success:1});}});assert.deepEqual(retried,['b']);
  f.db.prepare('DELETE FROM settings WHERE tenant_id=? AND key=?').run('default',TICK_STATE);
  let context;await runner.run({tenantId:'default',run:async()=>{context=currentTenantRequest().context;f.db.prepare('DELETE FROM settings WHERE tenant_id=? AND key=?').run('default',TICK_LEASE);assert.throws(()=>validateContext(f.db,context,{permission:'draws.run',write:true}),e=>e.status===409);return Response.json({success:0});}});
  assert.throws(()=>validateContext(f.db,context,{permission:'draws.run',write:true}),e=>e.status===409);
 }finally{f.close();}
});
test('global audit retention runs once per day and does not mutate tenant tables',async()=>{
 const f=await tenantFixture();try{
  f.db.prepare('INSERT INTO platform_audit_logs(id,action,resource,result,created_at) VALUES(?,?,?,?,?)').run('old','test','x','success','2020-01-01');const before=JSON.stringify(f.db.prepare('SELECT * FROM predictions').all());
  assert.ok(maintainPlatform(f.db).deleted>=1);assert.equal(maintainPlatform(f.db).skipped,true);assert.equal(JSON.stringify(f.db.prepare('SELECT * FROM predictions').all()),before);
 }finally{f.close();}
});
