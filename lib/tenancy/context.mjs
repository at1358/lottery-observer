import {randomUUID} from 'node:crypto';
import {verifyPassword, digest} from '../password.mjs';
import {effectivePermissions, hasPermission, permissionError} from './permissions.mjs';

const contexts = new WeakMap();
const now = () => new Date().toISOString();
export function denied(message='需要有效租户上下文',status=403) { return Object.assign(new Error(message),{status}); }
function userSession(db, hash) {
  if (!/^[a-f0-9]{64}$/.test(hash||'')) throw denied('请先登录',401);
  const row = db.prepare(`SELECT u.*,s.auth_revision AS session_auth_revision,s.context_revision,s.active_tenant_id,s.view_mode,s.expires_at
    FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=?`).get(hash);
  if (!row || !row.enabled || row.deleted_at || row.expires_at<=now() || row.auth_revision!==row.session_auth_revision) throw denied('会话已失效，请重新登录',401);
  return row;
}
export function audit(db, actor, tenant, action, resource, result='success') {
  // Only structured identifiers are recorded. Never log bodies, passwords,
  // URLs containing webhook keys, session hashes or exported secrets.
  db.prepare('INSERT INTO platform_audit_logs(id,actor_id,target_tenant_id,action,resource,result,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(randomUUID(),actor||null,tenant||null,action,String(resource||'').slice(0,160),result,now());
}
export function sessionContext(db, sessionHash, {tenantId}={}) {
  const user=userSession(db,sessionHash);
  if (user.user_kind!=='platform_admin' && tenantId!==undefined) {
    audit(db,user.id,user.tenant_id,'tenant-override-denied',null,'denied'); throw denied('普通账号不能指定租户');
  }
  // Tenant selection must already be stored in the session by switchTenant.
  if (tenantId!==undefined && tenantId!==user.active_tenant_id) throw denied('请先切换租户');
  const token=Object.freeze({});
  contexts.set(token,{db,sessionHash,authRevision:user.auth_revision,contextRevision:user.context_revision,userId:user.id});
  return token;
}
export function validateContext(db, context, {write=false,permission,platform=false}={}) {
  const state=contexts.get(context);
  if(!state || state.db!==db)throw denied();
  if(state.service){
    if(platform)throw denied();
    const tenant=db.prepare('SELECT * FROM tenants WHERE id=? AND status=?').get(state.tenantId,'active');if(!tenant)throw denied('租户不存在或停用',404);
    if(state.leaseOwner){const lease=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(state.tenantId,state.leaseKey||'tenantTickLease');const value=lease?JSON.parse(lease.value):null;if(value?.owner!==state.leaseOwner||value.expiresAt<=Date.now())throw denied('租户任务租约已失效',409);}
    return {...state,tenant,user:{id:null,role:'admin'},superadmin:false};
  }
  const user=userSession(db,state.sessionHash);
  if(user.auth_revision!==state.authRevision || user.context_revision!==state.contextRevision)throw denied('租户或权限已变更，请刷新',401);
  const superadmin=user.user_kind==='platform_admin';
  if(platform){if(!superadmin){audit(db,user.id,user.tenant_id,'platform-access-denied',null,'denied');throw denied();}return {...state,user};}
  const tenantId=superadmin?user.active_tenant_id:user.tenant_id;
  if(superadmin && user.view_mode==='all_read')throw denied('全部租户视图不能用于单租户查询');
  const tenant=db.prepare('SELECT * FROM tenants WHERE id=?').get(tenantId);
  if(!tenant||tenant.status==='importing'||tenant.status!=='active'&&(!superadmin||write))throw denied('租户已停用或未选择');
  if(superadmin && write){
    const lease=db.prepare('SELECT token_hash FROM admin_write_leases WHERE session_hash=? AND tenant_id=? AND context_revision=? AND revoked_at IS NULL AND expires_at>?')
      .get(state.sessionHash,tenantId,user.context_revision,now());
    if(user.view_mode!=='tenant_write' || !lease)throw denied('超级管理员当前为只读；请重新确认写入');
  }
  if(!superadmin){
    const template=db.prepare('SELECT permissions_json FROM role_templates WHERE id=?').get(user.template_id);
    const permissions=effectivePermissions(JSON.parse(template?.permissions_json||'[]'),JSON.parse(user.permission_overrides));
    if(!permission || !hasPermission(permissions,permission))throw permissionError();
  }
  return {...state,user,tenant,tenantId,superadmin};
}
// Identity facts are not an authorization grant. Business repositories still
// call validateContext with the route's exact permission on every execution.
export function contextIdentity(db,context){
  const state=contexts.get(context);if(!state||state.db!==db)throw denied();
  if(state.service)return {...validateContext(db,context),permissions:[],service:true};
  const user=userSession(db,state.sessionHash);
  if(user.auth_revision!==state.authRevision||user.context_revision!==state.contextRevision)throw denied('会话上下文已变更',401);
  if(user.user_kind==='tenant'&&!db.prepare('SELECT id FROM tenants WHERE id=? AND status=?').get(user.tenant_id,'active'))throw denied('租户已停用',401);
  const template=user.user_kind==='tenant'?db.prepare('SELECT permissions_json FROM role_templates WHERE id=?').get(user.template_id):null;
  return {...state,user,superadmin:user.user_kind==='platform_admin',tenantId:user.user_kind==='platform_admin'?user.active_tenant_id:user.tenant_id,permissions:template?effectivePermissions(JSON.parse(template.permissions_json),JSON.parse(user.permission_overrides)):[]};
}
// Only the server's verified machine-token boundary calls this constructor.
// A machine context is always one explicit tenant, never platform management.
export function serviceContext(db,tenantId,{leaseOwner,leaseKey='tenantTickLease'}={}){
  if(!['tenantTickLease','tenantTickLease:deadline','tenantTickLease:critical','tenantTickLease:normal'].includes(leaseKey))throw denied('任务租约类型无效');
  if(typeof tenantId!=='string'||!tenantId)throw denied('服务任务必须指定有效租户');
  if(!db.prepare('SELECT id FROM tenants WHERE id=? AND status=?').get(tenantId,'active'))throw denied('服务任务必须指定有效租户',404);
  const token=Object.freeze({});contexts.set(token,{db,tenantId,service:true,leaseOwner,leaseKey});return token;
}
export function switchTenant(db,context,tenantId=null){
  db.exec('BEGIN IMMEDIATE');
  try{
    const state=validateContext(db,context,{platform:true});
    if(tenantId!==null && !db.prepare("SELECT id FROM tenants WHERE id=? AND status<>'importing'").get(tenantId))throw denied('租户不存在',404);
    db.prepare('UPDATE app_sessions SET active_tenant_id=?,view_mode=?,context_revision=context_revision+1 WHERE token_hash=?')
      .run(tenantId,tenantId===null?'all_read':'tenant_read',state.sessionHash);
    db.prepare('UPDATE admin_write_leases SET revoked_at=? WHERE session_hash=? AND revoked_at IS NULL').run(now(),state.sessionHash);
    audit(db,state.user.id,tenantId,'tenant-switch',null);db.exec('COMMIT');
    return sessionContext(db,state.sessionHash);
  }catch(error){db.exec('ROLLBACK');throw error;}
}
export async function confirmTenantWrite(db,context,password){
  const initial=validateContext(db,context,{platform:true});
  if(!initial.user.active_tenant_id)throw denied('请先选择单个租户');
  // Reuse password throttling storage; a valid session is not a password bypass.
  const key='tenant-write:'+initial.user.id, reset=new Date(Date.now()+15*60000).toISOString();
  db.prepare('INSERT INTO login_attempts(key,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END').run(key,reset,now(),now());
  if(db.prepare('SELECT attempts FROM login_attempts WHERE key=?').get(key).attempts>8)throw denied('尝试过多，请15分钟后重试',429);
  if(!await verifyPassword(password,initial.user.password_hash)){audit(db,initial.user.id,initial.user.active_tenant_id,'write-confirmation',null,'denied');throw denied('当前密码不正确');}
  const leaseHash=await digest(randomUUID());
  db.exec('BEGIN IMMEDIATE');
  try{
    const state=validateContext(db,context,{platform:true});
    if(state.user.password_hash!==initial.user.password_hash)throw denied('账号已变更');
    const tenant=db.prepare('SELECT id FROM tenants WHERE id=? AND status=?').get(state.user.active_tenant_id,'active');
    if(!tenant)throw denied('租户已停用');
    db.prepare('UPDATE app_sessions SET view_mode=?,context_revision=context_revision+1 WHERE token_hash=?').run('tenant_write',state.sessionHash);
    db.prepare('UPDATE admin_write_leases SET revoked_at=? WHERE session_hash=? AND revoked_at IS NULL').run(now(),state.sessionHash);
    db.prepare('INSERT INTO admin_write_leases(token_hash,session_hash,tenant_id,context_revision,created_at,expires_at) VALUES(?,?,?,?,?,?)')
      .run(leaseHash,state.sessionHash,tenant.id,state.user.context_revision+1,now(),new Date(Date.now()+15*60000).toISOString());
    db.prepare('DELETE FROM login_attempts WHERE key=?').run(key);
    audit(db,state.user.id,tenant.id,'write-confirmation',null);db.exec('COMMIT');
    return sessionContext(db,state.sessionHash);
  }catch(error){db.exec('ROLLBACK');throw error;}
}
