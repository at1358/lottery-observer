import test from 'node:test';
import assert from 'node:assert/strict';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {sessionContext,switchTenant,confirmTenantWrite} from '../lib/tenancy/context.mjs';
import {tenantStore} from '../lib/tenancy/store.mjs';
import {platformStore} from '../lib/tenancy/platform-store.mjs';
import {DatabaseSync} from 'node:sqlite';
const source=id=>({id,name:id,kind:'numbers',year:2026,created_at:new Date().toISOString()});
test('missing, forged and other-database tenant contexts fail closed',async()=>{
  const f=await tenantFixture();try{
    for(const c of [undefined,{},Object.freeze({tenantId:'default'})])assert.throws(()=>tenantStore(f.db,c).list('sources'),e=>e.status===403);
    assert.throws(()=>sessionContext(f.db,'f'.repeat(64)),e=>e.status===401);
    const token=f.session('a');assert.throws(()=>sessionContext(f.db,token,{tenantId:'default'}),e=>e.status===403);
    const other=new DatabaseSync(':memory:');try{assert.throws(()=>tenantStore(other,sessionContext(f.db,token)).list('sources'),e=>e.status===403);}finally{other.close();}
  }finally{f.close();}
});
test('new tenant is empty; IDs, folders, years, draws and settings can repeat without cross-tenant reads or writes',async()=>{
  const f=await tenantFixture();try{
    const adminToken=f.session('admin','all_read'),admin=sessionContext(f.db,adminToken),platform=platformStore(f.db,admin),b=platform.createTenant('租户B');
    const aStore=tenantStore(f.db,sessionContext(f.db,f.session('a')));
    f.db.prepare("UPDATE app_users SET tenant_id=?,template_id='builtin:admin' WHERE id='operator'").run(b);
    const bContext=sessionContext(f.db,f.session('operator')),bStore=tenantStore(f.db,bContext);
    assert.throws(()=>platformStore(f.db,bContext).createTenant('forged-platform'),e=>e.status===403);
    for(const table of ['sources','predictions','folders','draws','trash'])assert.equal(bStore.list(table).length,0);
    assert.equal(bStore.setting('drawSchedule').enabled,false);
    bStore.insert('folders',{id:'kind:36码',name:'B文件夹',created_at:new Date().toISOString()});
    bStore.insert('sources',{...source('source-a'),folder_id:'kind:36码'});
    bStore.insert('draws',{id:'draw-a',year:2026,issue:'001',number:49,provenance:'manual',updated_at:new Date().toISOString()});
    assert.equal(aStore.get('draws','draw-a').number,1);assert.equal(bStore.get('draws','draw-a').number,49);
    assert.throws(()=>bStore.get('predictions','p-a'),e=>e.status===404);
    assert.throws(()=>bStore.deleteMany('sources',['source-a','only-in-a']),e=>e.status===404);
    assert.ok(bStore.get('sources','source-a'));assert.ok(aStore.get('sources','source-a'));
    assert.throws(()=>bStore.update('sources','source-a',{tenant_id:'default'}),e=>e.status===403);
    aStore.insert('folders',{id:'a-only',name:'A私有目录',created_at:new Date().toISOString()});
    assert.throws(()=>bStore.insert('sources',{...source('bad-reference'),folder_id:'a-only'}),/FOREIGN KEY/);
    assert.equal(platform.summary('sources').total,2);
    assert.equal(platform.summary('sources').rows.reduce((n,r)=>n+r.count,0),2);
  }finally{f.close();}
});
test('viewer cannot write or access platform management, role changes immediately invalidate contexts',async()=>{
  const f=await tenantFixture();try{
    const token=f.session('viewer'),ctx=sessionContext(f.db,token),store=tenantStore(f.db,ctx);
    assert.equal(store.list('sources').length,1);
    assert.throws(()=>store.deleteMany('sources',['source-a']),e=>e.status===403);
    const operatorStore=tenantStore(f.db,sessionContext(f.db,f.session('operator')));
    assert.throws(()=>operatorStore.deleteMany('sources',['source-a']),e=>e.status===403);
    assert.throws(()=>platformStore(f.db,ctx).createTenant('forged'),e=>e.status===403);
    assert.ok(f.db.prepare("SELECT id FROM platform_audit_logs WHERE action='platform-access-denied'").get());
    f.db.prepare("UPDATE app_users SET auth_revision=auth_revision+1 WHERE id='viewer'").run();
    assert.throws(()=>store.list('sources'),e=>e.status===401);
  }finally{f.close();}
});
test('platform reads are read-only; password confirmation grants 15 minute bound lease, switch and expiry revoke it',async()=>{
  const f=await tenantFixture();try{
    const token=f.session('admin','all_read');let ctx=switchTenant(f.db,sessionContext(f.db,token),'default');
    assert.throws(()=>tenantStore(f.db,ctx).insert('sources',source('new')),e=>e.status===403);
    await assert.rejects(confirmTenantWrite(f.db,ctx,'incorrect'),e=>e.status===403);
    ctx=await confirmTenantWrite(f.db,ctx,f.password);
    const lease=f.db.prepare('SELECT * FROM admin_write_leases WHERE revoked_at IS NULL').get();
    assert.ok(Date.parse(lease.expires_at)-Date.parse(lease.created_at)<=900000);
    tenantStore(f.db,ctx).insert('sources',source('new'));
    assert.ok(f.db.prepare("SELECT id FROM platform_audit_logs WHERE action='create' AND target_tenant_id='default'").get());
    f.db.prepare("UPDATE admin_write_leases SET expires_at='2000-01-01'").run();
    assert.throws(()=>tenantStore(f.db,ctx).insert('sources',source('expired')),e=>e.status===403);
    const old=ctx;ctx=switchTenant(f.db,ctx,null);
    assert.throws(()=>tenantStore(f.db,old).list('sources'),e=>e.status===401);
    assert.throws(()=>tenantStore(f.db,ctx).list('sources'),e=>e.status===403);
  }finally{f.close();}
});
test('quotas cover create, restoration, plans and minimum interval; inactive tenants lose sessions',async()=>{
  const f=await tenantFixture();try{
    const platform=platformStore(f.db,sessionContext(f.db,f.session('admin','all_read')));
    platform.setTenant('default',{quotas:{max_sources:1,max_combinations:1,max_simulations:1,min_collection_interval:60}});
    const ctx=sessionContext(f.db,f.session('a')),store=tenantStore(f.db,ctx);
    assert.throws(()=>store.insert('sources',source('over')),e=>e.status===409);
    assert.throws(()=>store.update('sources','source-a',{interval:59}),e=>e.status===422);
    assert.throws(()=>store.setSetting('combinationPlan:new',{id:'new'}),e=>e.status===409);
    assert.throws(()=>store.setSetting('simulationPlan:new',{id:'new'}),e=>e.status===409);
    store.setSetting('combinationPlan:c1',{id:'c1',deletedAt:'now'});store.setSetting('combinationPlan:new',{id:'new'});
    assert.throws(()=>store.setSetting('combinationPlan:c1',{id:'c1'}),e=>e.status===409);
    assert.equal(store.setting('combinationPlan:c1').deletedAt,'now');
    platform.setTenant('default',{status:'disabled'});
    assert.throws(()=>store.list('sources'),e=>e.status===401);
  }finally{f.close();}
});
test('audit retention defaults to 180 days and only platform can configure or prune',async()=>{
  const f=await tenantFixture();try{
    const platform=platformStore(f.db,sessionContext(f.db,f.session('admin','all_read')));
    assert.equal(JSON.parse(f.db.prepare("SELECT value FROM platform_state WHERE key='auditRetentionDays'").get().value),180);
    f.db.prepare('INSERT INTO platform_audit_logs(id,action,result,created_at) VALUES(?,?,?,?)').run('old','read','success','2000-01-01');
    platform.auditRetention(365);assert.equal(platform.pruneAudit(),1);
    assert.ok(f.db.prepare("SELECT id FROM platform_audit_logs WHERE action='prune-audit'").get());
  }finally{f.close();}
});
