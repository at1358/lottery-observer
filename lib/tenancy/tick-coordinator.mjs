import {randomUUID} from 'node:crypto';
import {serviceContext,denied} from './context.mjs';
import {withTenantRequest} from './request-context.mjs';
import {withTickWork,tickShouldYield} from './tick-work.mjs';
export const TICK_LEASE='tenantTickLease',TICK_STATE='tenantTickState';
export const TICK_CURSOR='tenantTickStartCursor';
const phases=['full','deadline','critical','normal'];
async function limited(items,callback,limit=3){let index=0;const results=new Array(items.length);await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(index<items.length){const slot=index++;results[slot]=await callback(items[slot]);}}));return results;}
// Internal only: HTTP constructs this runner after checking the machine token.
export function createTickCoordinator(db,{clock=Date.now,leaseMs=15*60000,heartbeatMs=60000}={}){
 const read=(tenant,key)=>{const row=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(tenant,key);return row?JSON.parse(row.value):null;};
 const put=(tenant,key,value)=>db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(tenant,key,JSON.stringify(value));
 const tx=callback=>{db.exec('BEGIN IMMEDIATE');try{const result=callback();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
 const claim=(tenant,leaseKey,stateKey)=>tx(()=>{
  if(!db.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").get(tenant))throw denied('租户不存在或停用',404);
  const previous=read(tenant,leaseKey),state=read(tenant,stateKey),at=clock();
  if(previous?.expiresAt>at)return {skipped:true,reason:'leased'};
  if(state?.retryAt>at)return {skipped:true,reason:'retry-wait'};
  const lease={owner:randomUUID(),startedAt:at,expiresAt:at+leaseMs};put(tenant,leaseKey,lease);return lease;
 });
 const renew=(tenant,owner,key)=>tx(()=>{const current=read(tenant,key);if(current?.owner!==owner||current.expiresAt<=clock())return false;put(tenant,key,{...current,expiresAt:clock()+leaseMs});return true;});
 const finish=(tenant,owner,state,leaseKey,stateKey)=>tx(()=>{const current=read(tenant,leaseKey);if(current?.owner!==owner)return false;put(tenant,stateKey,state);db.prepare('DELETE FROM settings WHERE tenant_id=? AND key=? AND value=?').run(tenant,leaseKey,JSON.stringify(current));return true;});
 return Object.freeze({
 plan(){return tx(()=>{const ids=db.prepare("SELECT id FROM tenants WHERE status='active' ORDER BY created_at,id").all(),row=db.prepare('SELECT value FROM platform_state WHERE key=?').get(TICK_CURSOR),last=row?JSON.parse(row.value):null,index=ids.findIndex(t=>t.id===last),start=ids.length?(index+1)%ids.length:0,tenants=[...ids.slice(start),...ids.slice(0,start)];if(tenants.length)db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(TICK_CURSOR,JSON.stringify(tenants[0].id));return {mode:'tenant-plan-v2',tenants:tenants.map(t=>({tenantId:t.id})),budgetMs:45000,concurrency:3};});},
 async runAll({tenantId,run,budgetMs=45000}){const tenants=tenantId?[{tenantId}]:this.plan().tenants,rows=new Map(tenants.map(t=>[t.tenantId,{tenantId:t.tenantId,success:0,failed:0,remaining:0}]));for(const phase of ['deadline','critical','normal'])await limited(tenants,async t=>{const result=await this.run({tenantId:t.tenantId,phase,run,budgetMs}),row=rows.get(t.tenantId);row.success+=result.success;row.failed+=result.failed;if(phase==='normal')row.remaining=result.remaining;});const all=[...rows.values()];return {success:all.reduce((n,r)=>n+r.success,0),failed:all.reduce((n,r)=>n+r.failed,0),remaining:all.reduce((n,r)=>n+r.remaining,0),tenants:all};},
 async run({tenantId,run,phase='full',budgetMs=45000}){
  if(!phases.includes(phase)||!Number.isInteger(budgetMs)||budgetMs<1||budgetMs>45000)throw denied('巡检阶段或预算无效',422);
  const leaseKey=TICK_LEASE+(phase==='full'?'':':'+phase),stateKey=TICK_STATE+(phase==='full'?'':':'+phase);
  const tenants=tenantId?[{id:tenantId}]:phase==='full'?db.prepare("SELECT id FROM tenants WHERE status='active' ORDER BY created_at,id").all():this.plan().tenants.map(t=>({id:t.tenantId}));
  const rows=[];
  for(const {id} of tenants){
   let lease,timer;try{
    lease=claim(id,leaseKey,stateKey);if(lease.skipped){rows.push({tenantId:id,phase,...lease,success:0,failed:0,remaining:0});continue;}
    timer=setInterval(()=>{try{renew(id,lease.owner,leaseKey);}catch{/* Expired/lost lease is rejected by the business context. */}},heartbeatMs);timer.unref?.();
    const context=serviceContext(db,id,{leaseOwner:lease.owner,leaseKey}),startedAt=clock();
    const result=await withTenantRequest(db,context,'settings.edit',true,()=>withTickWork(phase,budgetMs,async()=>{let success=0,failed=0,remaining=0,yielded=false;for(let batch=0;batch<12;batch++){const response=await run(id);if(!response.ok)throw Error('租户业务巡检未完成');const value=await response.json();success+=Number(value.success)||0;failed+=Number(value.failed)||0;remaining=Number(value.remaining)||0;yielded ||= !!value.yielded;if(phase!=='normal'||!remaining||yielded||tickShouldYield())break;}return {success,failed,remaining,yielded};}));
    const summary={tenantId:id,phase,success:result.success,failed:result.failed,remaining:result.remaining,yielded:result.yielded};
    if(!finish(id,lease.owner,{lastRun:new Date(startedAt).toISOString(),finishedAt:new Date(clock()).toISOString(),...summary,status:summary.failed?'partial':summary.yielded?'yielded':'success',retryAt:null},leaseKey,stateKey))summary.leaseLost=true;
    rows.push(summary);
   }catch(error){
    if(lease?.owner)try{finish(id,lease.owner,{lastRun:new Date(clock()).toISOString(),status:'failed',error:'租户巡检异常',retryAt:clock()+60000},leaseKey,stateKey);}catch{/* A tenant's bookkeeping failure must not abort the next tenant. */}
    rows.push({tenantId:id,success:0,failed:1,remaining:0,error:error.status===404?'租户不存在或停用':'租户巡检异常；其他租户继续执行'});
   }finally{clearInterval(timer);}
  }
  return {success:rows.reduce((n,r)=>n+r.success,0),failed:rows.reduce((n,r)=>n+r.failed,0),remaining:rows.reduce((n,r)=>n+r.remaining,0),tenants:rows};
 }});
}
