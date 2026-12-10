import {randomBytes,randomUUID} from 'node:crypto';
import {digest,hashPassword,verifyPassword} from '../password.mjs';
import {sessionLifetime} from '../session-policy.mjs';
import {sessionContext,contextIdentity,validateContext,denied,audit,switchTenant,confirmTenantWrite} from './context.mjs';
import {BUSINESS_PERMISSIONS,ROLE_TEMPLATES,effectivePermissions} from './permissions.mjs';
import {requireTenantHttps} from './https-policy.mjs';
import {socketContext} from './socket-context.mjs';
import {platformStore} from './platform-store.mjs';

const now=()=>new Date().toISOString();
const fields=input=>{
  const username=String(input.username||'').trim().toLowerCase(),name=String(input.name||'').trim();
  if(!/^[a-z0-9][a-z0-9_.@-]{2,63}$/.test(username)||!name||name.length>60)throw denied('账号或姓名格式无效',422);
  return {username,name};
};
export function tenantAccounts(db,config){
  const secure=request=>requireTenantHttps(request,{publicOrigin:config.TENANCY_PUBLIC_ORIGIN,trustedProxy:config.TENANCY_TRUST_PROXY==='1',...socketContext()});
  async function identify(headers){
    const raw=headers.get('cookie')?.match(/(?:^|;\s*)observer_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(!raw)throw denied('请先登录',401);
    const context=sessionContext(db,await digest(raw));return {context,...contextIdentity(db,context)};
  }
  const dto=state=>({id:state.user.id,username:state.user.username,name:state.user.name,role:state.user.role,bootstrap:false,
    userKind:state.user.user_kind,tenantId:state.tenantId,viewMode:state.user.view_mode,
    permissions:state.superadmin?[...BUSINESS_PERMISSIONS]:[...state.permissions],canManagePush:state.superadmin||state.permissions.includes('wecom.edit'),
    tenantName:state.tenantId?db.prepare('SELECT name FROM tenants WHERE id=?').get(state.tenantId)?.name:null,
    writeLeaseExpiresAt:state.superadmin&&state.user.view_mode==='tenant_write'?db.prepare('SELECT expires_at FROM admin_write_leases WHERE session_hash=? AND tenant_id=? AND context_revision=? AND revoked_at IS NULL AND expires_at>? ORDER BY expires_at DESC LIMIT 1').get(state.sessionHash,state.tenantId,state.user.context_revision,now())?.expires_at||null:null});
  function consume(key,limit){
    const reset=new Date(Date.now()+900000).toISOString();
    db.prepare('INSERT INTO login_attempts(key,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END').run(key,reset,now(),now());
    if(db.prepare('SELECT attempts FROM login_attempts WHERE key=?').get(key).attempts>limit)throw denied('尝试次数过多',429);
  }
  const cookie=(token,request)=>`observer_session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${token?sessionLifetime(request.headers.get('user-agent')||''):0}`;
  const platform=context=>validateContext(db,context,{platform:true});
  function revoke(id){
    db.prepare('UPDATE admin_write_leases SET revoked_at=? WHERE session_hash IN(SELECT token_hash FROM app_sessions WHERE user_id=?) AND revoked_at IS NULL').run(now(),id);
    db.prepare('DELETE FROM app_sessions WHERE user_id=?').run(id);
  }
  function tx(callback){db.exec('BEGIN IMMEDIATE');try{const result=callback();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}
  function template(input){
    const id=input.templateId||'builtin:'+input.role,row=db.prepare('SELECT * FROM role_templates WHERE id=?').get(id);
    if(!row)throw denied('角色模板不存在',422);
    const overrides=input.permissionOverrides||{};effectivePermissions(JSON.parse(row.permissions_json),overrides);
    const role=ROLE_TEMPLATES.some(t=>t.role===input.role)?input.role:'viewer';
    return {id,overrides:JSON.stringify(overrides),role};
  }
  function tenant(id){if(!db.prepare('SELECT id FROM tenants WHERE id=? AND status=?').get(id,'active'))throw denied('租户不存在或停用',404);}
  return Object.freeze({
    secure,identify,dto,
    state(){return {initialized:db.prepare('SELECT COUNT(*) AS n FROM app_users').get().n>0,standalone:true};},
    async principal(headers){try{return dto(await identify(headers));}catch(error){if([401,403].includes(error.status))return null;throw error;}},
    async login(input,request){
      secure(request);const username=String(input.username||'').trim().toLowerCase(),key='user:'+await digest(username);
      consume('ip:'+await digest(socketContext().remoteAddress||'unknown'),60);consume(key,8);
      const user=db.prepare('SELECT * FROM app_users WHERE username=?').get(username);
      const dummy='pbkdf2-sha256$100000$00000000000000000000000000000000$'+'0'.repeat(64);
      if(!await verifyPassword(input.password,user?.password_hash||dummy)||!user?.enabled||user.deleted_at)throw denied('用户名或密码不正确，或账号已停用',401);
      if(user.user_kind==='tenant')tenant(user.tenant_id);
      const token=randomBytes(32).toString('hex'),hash=await digest(token);
      tx(()=>{
        const fresh=db.prepare('SELECT * FROM app_users WHERE id=? AND auth_revision=? AND enabled=1 AND deleted_at IS NULL').get(user.id,user.auth_revision);
        if(!fresh||fresh.password_hash!==user.password_hash)throw denied('账号已变更，请重新登录',401);
        db.prepare('INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at,auth_revision,view_mode) VALUES(?,?,?,?,?,?)').run(hash,user.id,new Date(Date.now()+sessionLifetime(request.headers.get('user-agent')||'')*1000).toISOString(),now(),user.auth_revision,user.user_kind==='platform_admin'?'all_read':'tenant_read');
        db.prepare('UPDATE app_users SET last_login=? WHERE id=?').run(now(),user.id);db.prepare('DELETE FROM login_attempts WHERE key=?').run(key);
      });
      return {user:dto({context:sessionContext(db,hash),...contextIdentity(db,sessionContext(db,hash))}),cookie:cookie(token,request)};
    },
    async logout(request){
      const raw=request.headers.get('cookie')?.match(/(?:^|;\s*)observer_session=([a-f0-9]{64})(?:;|$)/)?.[1];
      if(raw){const hash=await digest(raw);tx(()=>{db.prepare('UPDATE admin_write_leases SET revoked_at=? WHERE session_hash=?').run(now(),hash);db.prepare('DELETE FROM app_sessions WHERE token_hash=?').run(hash);});}
      return cookie('',request);
    },
    async password(context,input){
      const state=contextIdentity(db,context);if(input.id&&input.id!==state.user.id){audit(db,state.user.id,state.tenantId,'password-reset-denied',null,'denied');throw denied();}
      consume('password:'+state.user.id,8);if(!await verifyPassword(input.currentPassword,state.user.password_hash))throw denied('当前密码不正确');
      const hash=await hashPassword(input.password);
      tx(()=>{contextIdentity(db,context);db.prepare('UPDATE app_users SET password_hash=?,auth_revision=auth_revision+1 WHERE id=?').run(hash,state.user.id);revoke(state.user.id);audit(db,state.user.id,state.tenantId,'own-password-change',state.user.id);});
      return {saved:true,reauthenticate:true};
    },
    users(context){platform(context);return db.prepare('SELECT id,username,name,role,enabled,tenant_id,user_kind,template_id,permission_overrides,created_at,last_login,deleted_at FROM app_users WHERE deleted_at IS NULL ORDER BY created_at').all();},
    async createUser(context,input){
      const actor=platform(context),value=fields(input),t=template(input);tenant(input.tenantId);
      const hash=await hashPassword(input.password),id=randomUUID();
      tx(()=>{platform(context);tenant(input.tenantId);db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id,permission_overrides) VALUES(?,?,?,?,?,1,?,?,?, ?,?)').run(id,value.username,value.name,hash,t.role,now(),'tenant',input.tenantId,t.id,t.overrides);audit(db,actor.user.id,input.tenantId,'create-user',id);});return {created:true,id};
    },
    updateUser(context,input){return tx(()=>{
      const actor=platform(context),target=db.prepare('SELECT * FROM app_users WHERE id=? AND deleted_at IS NULL').get(input.id);if(!target||target.user_kind!=='tenant')throw denied('仅支持编辑租户用户',404);
      const t=template(input),tenantId=input.tenantId||target.tenant_id;tenant(tenantId);
      const name=String(input.name||'').trim();if(!name||name.length>60)throw denied('姓名格式无效',422);
      db.prepare('UPDATE app_users SET name=?,role=?,enabled=?,tenant_id=?,template_id=?,permission_overrides=?,auth_revision=auth_revision+1 WHERE id=?').run(name,t.role,input.enabled?1:0,tenantId,t.id,t.overrides,target.id);revoke(target.id);audit(db,actor.user.id,tenantId,'update-user-permissions',target.id);return {saved:true};
    });},
    async platformAction(context,path,input={}){
      const actor=platform(context),store=platformStore(db,context);
      if(path==='platform/tenants')return {tenants:db.prepare("SELECT * FROM tenants WHERE status<>'importing' ORDER BY created_at").all()};
      if(path==='platform/users')return this.users(context);
      if(path==='platform/permissions')return {permissions:BUSINESS_PERMISSIONS,templates:db.prepare('SELECT * FROM role_templates').all()};
      if(path==='platform/audit'){audit(db,actor.user.id,null,'read-audit',null);return {rows:db.prepare('SELECT * FROM platform_audit_logs ORDER BY created_at DESC LIMIT 1000').all()};}
      if(path==='platform/summary')return store.summary(input.table||'sources');
      if(path==='platform/records')return store.records(input);
      if(path==='platform/tenants/create')return {id:store.createTenant(input.name)};
      if(path==='platform/tenants/update'){store.setTenant(input.id,{status:input.status,quotas:input.quotas});return {saved:true};}
      if(path==='platform/switch')return dto({context:switchTenant(db,context,input.tenantId??null),...contextIdentity(db,sessionContext(db,actor.sessionHash))});
      if(path==='platform/confirm-write'){const next=await confirmTenantWrite(db,context,input.password);return dto({context:next,...contextIdentity(db,next)});}
      if(path==='platform/users/reset-password'){
        const target=db.prepare("SELECT * FROM app_users WHERE id=? AND user_kind='tenant' AND deleted_at IS NULL").get(input.id);if(!target)throw denied('用户不存在',404);
        const hash=await hashPassword(input.password);return tx(()=>{platform(context);db.prepare('UPDATE app_users SET password_hash=?,auth_revision=auth_revision+1 WHERE id=?').run(hash,target.id);revoke(target.id);audit(db,actor.user.id,target.tenant_id,'reset-user-password',target.id);return {saved:true};});
      }
      if(path==='platform/users/delete')return tx(()=>{const target=db.prepare("SELECT * FROM app_users WHERE id=? AND user_kind='tenant' AND deleted_at IS NULL").get(input.id);if(!target)throw denied('用户不存在',404);db.prepare('UPDATE app_users SET enabled=0,deleted_at=?,auth_revision=auth_revision+1 WHERE id=?').run(now(),target.id);revoke(target.id);audit(db,actor.user.id,target.tenant_id,'delete-user',target.id);return {deleted:true};});
      if(path==='platform/templates/save')return tx(()=>{
        const permissions=effectivePermissions(input.permissions||[]),id=input.id||randomUUID(),name=String(input.name||'').trim();if(!name||name.length>80)throw denied('模板名称无效',422);
        db.prepare('INSERT INTO role_templates(id,name,permissions_json,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,permissions_json=excluded.permissions_json,revision=revision+1').run(id,name,JSON.stringify(permissions),now());
        for(const user of db.prepare('SELECT id FROM app_users WHERE template_id=?').all(id)){revoke(user.id);db.prepare('UPDATE app_users SET auth_revision=auth_revision+1 WHERE id=?').run(user.id);}audit(db,actor.user.id,null,'save-role-template',id);return {id};
      });
      throw denied('接口不存在',404);
    },
  });
}
