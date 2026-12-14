import {mkdirSync,readdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {getDefaultAutoSelectFamilyAttemptTimeout,setDefaultAutoSelectFamilyAttemptTimeout} from 'node:net';
import {openTenantDatabase} from './tenancy/database.mjs';
import {prepareTenantStatement,currentTenantRequest,currentIdentityRequest} from './tenancy/request-context.mjs';
import {tenantAccounts} from './tenancy/accounts.mjs';
import {createHttpAccess} from './tenancy/http-access.mjs';
import {contextIdentity,validateContext,denied} from './tenancy/context.mjs';
import {emptyTenantSetting} from './tenancy/settings-registry.mjs';
import {safeFetcher} from './tenancy/ssrf.mjs';
import {safeWebSocket} from './tenancy/safe-websocket.mjs';
import {VIEW_MENU} from './tenancy/route-policy.mjs';
import {tenancyReady} from './tenancy/readiness.mjs';
import {publicResponseCache} from './tenancy/public-response-cache.mjs';
import {publicConnectionGate} from './tenancy/connection-gate.mjs';
import {tickNetwork,tickPhase,tickShouldYield,tickCheckpoint} from './tenancy/tick-work.mjs';
// Slow public routes need time to complete IPv4 before family fallback; keep
// larger operator settings and all per-request deadlines/TLS/DNS checks.
setDefaultAutoSelectFamilyAttemptTimeout(Math.max(2000,getDefaultAutoSelectFamilyAttemptTimeout()));
let database,accounts,access;
function upgraded(current){
 const found=!!current.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tenants'").get();
 if(found&&(process.env.TENANCY_BACKEND_ENABLED!=='1'||!tenancyReady(current))){
  if(database===current)database=undefined;current.close();
  throw Object.assign(Error('租户数据库尚未开放：所有阶段验收完成并配置HTTPS后才可启用'),{status:503});
 }
 return found;
}
function sqlite(){
 if(database){upgraded(database);return database;}
 const directory=path.resolve(process.env.DATA_DIR||'data');mkdirSync(directory,{recursive:true});
 const current=openTenantDatabase(path.join(directory,'observer.sqlite'));
 const tenant=upgraded(current);
 current.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 if(!tenant){
  current.exec('CREATE TABLE IF NOT EXISTS _schema_migrations(name TEXT PRIMARY KEY,applied_at TEXT NOT NULL);');
  const migrationDir=path.resolve(process.env.MIGRATIONS_DIR||'drizzle');
  for(const name of readdirSync(migrationDir).filter(n=>/^\d+.*\.sql$/.test(n)).sort()){
   if(current.prepare('SELECT name FROM _schema_migrations WHERE name=?').get(name))continue;
   current.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
   try{current.exec(readFileSync(path.join(migrationDir,name),'utf8'));current.prepare('INSERT INTO _schema_migrations VALUES(?,?)').run(name,new Date().toISOString());current.exec('COMMIT');}catch(e){current.exec('ROLLBACK');current.close();throw e;}
  }
  current.exec('PRAGMA foreign_keys=ON');
 }
 database=current;
 if(tenant){accounts=tenantAccounts(current,process.env);access=createHttpAccess(current,accounts,process.env);}
 return current;
}
function enabled(){return upgraded(sqlite());}
function quotas(db,tenantId){
 const tenant=db.prepare('SELECT * FROM tenants WHERE id=?').get(tenantId);
 const sources=db.prepare('SELECT COUNT(*) AS n FROM sources WHERE tenant_id=? AND deleted_batch IS NULL').get(tenantId).n;
 const combinations=db.prepare("SELECT COUNT(*) AS n FROM settings WHERE tenant_id=? AND key LIKE 'combinationPlan:%' AND json_extract(value,'$.deletedAt') IS NULL").get(tenantId).n;
 const simulations=db.prepare("SELECT COUNT(*) AS n FROM settings WHERE tenant_id=? AND key LIKE 'simulationPlan:%' AND json_extract(value,'$.deletedAt') IS NULL").get(tenantId).n;
 return {tenant,sources,combinations,simulations};
}
class Statement{
 constructor(sql,args=[],owner){this.sql=sql;this.args=args;this.owner=owner===undefined?(enabled()?currentTenantRequest().context:null):owner;}
 bind(...args){return new Statement(this.sql,args,this.owner);}
 execute(){
  const db=sqlite(),compiled=enabled()?prepareTenantStatement(db,this.sql,this.args):{sql:this.sql,args:this.args};
  if(compiled.access&&this.owner!==currentTenantRequest().context)throw denied('不能跨请求复用SQL语句');
  const check=compiled.access&&['sources','settings'].includes(compiled.target),owned=check&&!db.isTransaction;
  if(owned)db.exec('BEGIN IMMEDIATE');
  try{
   const before=check?quotas(db,compiled.access.tenantId):null;
   const r=db.prepare(compiled.sql).run(...compiled.args);
   if(check&&r.changes){const after=quotas(db,compiled.access.tenantId);for(const [key,max] of [['sources','max_sources'],['combinations','max_combinations'],['simulations','max_simulations']])if(after[key]>before[key]&&after[key]>after.tenant[max])throw denied('数量已达租户上限',409);}
   if(owned)db.exec('COMMIT');return {success:true,meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};
  }catch(error){if(owned)db.exec('ROLLBACK');throw error;}
 }
 async run(){return this.execute();}
 async all(){
  const db=sqlite(),compiled=enabled()?prepareTenantStatement(db,this.sql,this.args):{sql:this.sql,args:this.args};
  if(compiled.access&&this.owner!==currentTenantRequest().context)throw denied('不能跨请求复用SQL语句');
  const results=db.prepare(compiled.sql).all(...compiled.args);
  if(compiled.access&&!results.length&&/^SELECT value FROM settings WHERE key=\?$/i.test(this.sql.trim())){
   const fallback=emptyTenantSetting(this.args[0]);if(fallback!==null)results.push({value:JSON.stringify(fallback)});
  }
  return {results,success:true};
 }
}
const tenancy={
 enabled,
 async protect(request,callback){try{return enabled()?await access.protect(request,callback):await callback();}catch(error){if(error.status===503)return Response.json({error:error.message},{status:503,headers:{'Cache-Control':'no-store'}});throw error;}},
 accountState(){sqlite();return accounts.state();},
 principal(headers){sqlite();return accounts.principal(headers);},
 login(input,request){sqlite();return accounts.login(input,request);},
 bootstrap(){throw denied('升级数据库不能再次初始化');},
 logout(request){sqlite();return accounts.logout(request);},
 users(){return accounts.users(currentIdentityRequest().context);},
 createUser(input){return accounts.createUser(currentIdentityRequest().context,input);},
 updateUser(input){return accounts.updateUser(currentIdentityRequest().context,input);},
 changePassword(input){return accounts.password(currentIdentityRequest().context,input);},
 requirePrincipal(write=false){
  const state=currentIdentityRequest(),identity=contextIdentity(database,state.context);
  if(write){const request=currentTenantRequest();validateContext(database,state.context,{permission:request.permission,write:true});}
  return accounts.dto(identity);
 },
 authorizeService(){const state=currentTenantRequest(),identity=contextIdentity(database,state.context);if(!identity.service&&!identity.superadmin)throw denied();validateContext(database,state.context,{permission:state.permission,write:state.writeAllowed});},
 requirePoint(point){const state=currentTenantRequest();if(!state.writeAllowed)throw denied('读取请求不能执行外部动作');validateContext(database,state.context,{permission:point,write:true});},
 maintenanceTenant(){const state=currentTenantRequest();if(!state.writeAllowed)throw denied('读取请求不能执行资料修复');return validateContext(database,state.context,{permission:state.permission,write:true}).tenantId;},
 tickPhase,tickShouldYield,tickCheckpoint,
 async pageAccess(headers,view,{sourceId,materialId}={}){
  accounts.secure(new Request(process.env.TENANCY_PUBLIC_ORIGIN,{headers}));
  const identity=await accounts.identify(headers),menu=VIEW_MENU[view];if(!menu)throw denied('菜单不存在',404);
  if(menu==='self')return;
  if(menu==='platform'||identity.superadmin&&!identity.tenantId)validateContext(database,identity.context,{platform:true});
  else validateContext(database,identity.context,{permission:menu+'.view'});
  if(sourceId)access.own(identity,'sources',sourceId);if(materialId)access.plan(identity,'customMaterial',materialId);
 },
};
const publicFetch=safeFetcher({responseCache:publicResponseCache(),connectionGate:publicConnectionGate()});
export const env={...process.env,AUTH_MODE:'standalone',tenancy,fetchPublic(input,options){let sharePublic=false;if(enabled()){const state=currentTenantRequest(),identity=contextIdentity(database,state.context);sharePublic=!!identity.service&&!!identity.leaseOwner;}return options?.purpose==='webhook'?publicFetch(input,{...options,sharePublic}):tickNetwork(options,limited=>publicFetch(input,{...limited,sharePublic}));},openWebSocket:safeWebSocket({connectionGate:publicConnectionGate()}),DB:{prepare:sql=>new Statement(sql),async batch(statements){
 const db=sqlite();if(enabled()){const state=currentTenantRequest();if(statements.some(s=>!(s instanceof Statement)||s.owner!==state.context))throw denied('批量语句上下文不一致');}
 db.exec('BEGIN IMMEDIATE');try{const result=statements.map(s=>s.execute());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
}}};
