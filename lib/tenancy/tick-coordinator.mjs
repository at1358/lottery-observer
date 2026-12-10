import {randomUUID} from 'node:crypto';
import {serviceContext,denied} from './context.mjs';
import {withTenantRequest} from './request-context.mjs';
export const TICK_LEASE='tenantTickLease',TICK_STATE='tenantTickState';
// Internal only: HTTP constructs this runner after checking the machine token.
export function createTickCoordinator(db,{clock=Date.now,leaseMs=15*60000,heartbeatMs=60000}={}){
 const read=(tenant,key)=>{const row=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(tenant,key);return row?JSON.parse(row.value):null;};
 const put=(tenant,key,value)=>db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(tenant,key,JSON.stringify(value));
 const tx=callback=>{db.exec('BEGIN IMMEDIATE');try{const result=callback();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
 const claim=tenant=>tx(()=>{
  if(!db.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").get(tenant))throw denied('租户不存在或停用',404);
  const previous=read(tenant,TICK_LEASE),state=read(tenant,TICK_STATE),at=clock();
  if(previous?.expiresAt>at)return {skipped:true,reason:'leased'};
  if(state?.retryAt>at)return {skipped:true,reason:'retry-wait'};
  const lease={owner:randomUUID(),startedAt:at,expiresAt:at+leaseMs};put(tenant,TICK_LEASE,lease);return lease;
 });
 const renew=(tenant,owner)=>tx(()=>{const current=read(tenant,TICK_LEASE);if(current?.owner!==owner||current.expiresAt<=clock())return false;put(tenant,TICK_LEASE,{...current,expiresAt:clock()+leaseMs});return true;});
 const finish=(tenant,owner,state)=>tx(()=>{const current=read(tenant,TICK_LEASE);if(current?.owner!==owner)return false;put(tenant,TICK_STATE,state);db.prepare('DELETE FROM settings WHERE tenant_id=? AND key=? AND value=?').run(tenant,TICK_LEASE,JSON.stringify(current));return true;});
 return Object.freeze({async run({tenantId,run}){
  const tenants=tenantId?[{id:tenantId}]:db.prepare("SELECT id FROM tenants WHERE status='active' ORDER BY created_at,id").all();
  const rows=[];
  for(const {id} of tenants){
   let lease,timer;try{
    lease=claim(id);if(lease.skipped){rows.push({tenantId:id,...lease,success:0,failed:0,remaining:0});continue;}
    timer=setInterval(()=>{try{renew(id,lease.owner);}catch{/* Expired/lost lease is rejected by the business context. */}},heartbeatMs);timer.unref?.();
    const context=serviceContext(db,id,{leaseOwner:lease.owner}),startedAt=clock();
    const result=await withTenantRequest(db,context,'settings.edit',true,async()=>{const response=await run(id);if(!response.ok)throw Error('租户业务巡检未完成');return response.json();});
    const summary={tenantId:id,success:Number(result.success)||0,failed:Number(result.failed)||0,remaining:Number(result.remaining)||0};
    if(!finish(id,lease.owner,{lastRun:new Date(startedAt).toISOString(),finishedAt:new Date(clock()).toISOString(),...summary,status:summary.failed?'partial':'success',retryAt:null}))summary.leaseLost=true;
    rows.push(summary);
   }catch(error){
    if(lease?.owner)try{finish(id,lease.owner,{lastRun:new Date(clock()).toISOString(),status:'failed',error:'租户巡检异常',retryAt:clock()+60000});}catch{/* A tenant's bookkeeping failure must not abort the next tenant. */}
    rows.push({tenantId:id,success:0,failed:1,remaining:0,error:error.status===404?'租户不存在或停用':'租户巡检异常；其他租户继续执行'});
   }finally{clearInterval(timer);}
  }
  return {success:rows.reduce((n,r)=>n+r.success,0),failed:rows.reduce((n,r)=>n+r.failed,0),remaining:rows.reduce((n,r)=>n+r.remaining,0),tenants:rows};
 }});
}
