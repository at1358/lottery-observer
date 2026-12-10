import test from 'node:test';import assert from 'node:assert/strict';
import {tenantFixture} from './fixtures/tenant-database.mjs';import {createTickCoordinator} from '../lib/tenancy/tick-coordinator.mjs';
import {tickPhase,tickNetwork,tickShouldYield} from '../lib/tenancy/tick-work.mjs';
test('ten round plans rotate every active tenant to first; slow ordinary work never leases out critical/cutoff work',async()=>{
 const f=await tenantFixture();try{
  for(const id of ['b','c','d','e','disabled'])f.db.prepare('INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,id,id==='disabled'?'disabled':'active',id,id);
  const runner=createTickCoordinator(f.db),first=[];for(let i=0;i<10;i++){const plan=runner.plan();first.push(plan.tenants[0].tenantId);assert.equal(plan.tenants.length,5);}for(const id of ['default','b','c','d','e'])assert.equal(first.filter(t=>t===id).length,2);
  let started;const start=new Promise(resolve=>{started=resolve;});
  const slow=runner.run({tenantId:'default',phase:'normal',budgetMs:40,run:async()=>{started();try{await tickNetwork({timeout:18000},options=>new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});}));}catch(error){assert.equal(error.code,'TICK_BUDGET_EXHAUSTED');}assert.equal(tickShouldYield(),true);return Response.json({failed:0,remaining:20,yielded:true});}});
  await start;for(const phase of ['deadline','critical']){const urgent=await runner.run({tenantId:'default',phase,run:async()=>{assert.equal(tickPhase(),phase);assert.equal(tickShouldYield(),false);return Response.json({success:1});}});assert.equal(urgent.success,1);assert.equal(urgent.failed,0);}
  const keepAlive=setTimeout(()=>{},100);const result=await slow;clearTimeout(keepAlive);assert.equal(result.failed,0);assert.equal(result.remaining,20);assert.equal(result.tenants[0].yielded,true);
  assert.equal(JSON.parse(f.db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get('default','tenantTickState:normal').value).status,'yielded');
  f.db.exec("UPDATE tenants SET status='disabled' WHERE id='b'");assert.ok(!runner.plan().tenants.some(t=>t.tenantId==='b'));
 }finally{f.close();}
});
