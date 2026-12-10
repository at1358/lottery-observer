import {statSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {openTenantDatabase} from './database.mjs';
import {PRIVATE_TABLES} from './tables.mjs';
import {registeredSetting} from './settings-registry.mjs';
import {publicTarget} from './ssrf.mjs';
import {IMPLICIT_DEFAULTS,missingImplicitDefaults,GUARDED_TASKS} from './defaults.mjs';
const quote=value=>'"'+value.replaceAll('"','""')+'"';
export const RELATIONS=[['sources','folder_id','folders'],['folders','parent_id','folders'],['predictions','source_id','sources'],['snapshots','source_id','sources'],['jobs','source_id','sources'],['collection_periods','source_id','sources'],['revisions','prediction_id','predictions']];
export function inspectStructure(db,promoteUser){
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  const counts=Object.fromEntries(tables.map(t=>[t,db.prepare(`SELECT COUNT(*) AS n FROM ${quote(t)}`).get().n]));
  const errors=[],unknownSettings=[],invalidJsonSettings=[],orphans=[];
  if(!promoteUser||typeof promoteUser!=='string')errors.push('缺少--promote-user');
  const admin=tables.includes('app_users')?db.prepare('SELECT id,username,enabled,role FROM app_users WHERE username=?').get(promoteUser||''):null;
  if(!admin||admin.enabled!==1||admin.role!=='admin')errors.push('指定账号不存在、未启用或不是管理员');
  if(tables.includes('tenants'))errors.push('数据库已经升级；不能重复执行0009');
  if(!tables.includes('_schema_migrations')||!db.prepare('SELECT name FROM _schema_migrations WHERE name=?').get('0008_first_complete_prediction.sql'))errors.push('必须先完成旧版0000–0008迁移');
  for(const t of PRIVATE_TABLES)if(!tables.includes(t))errors.push('缺少表：'+t);
  if(tables.includes('settings'))for(const row of db.prepare('SELECT key,json_valid(value) AS valid FROM settings').iterate()){
    if(!registeredSetting(row.key))unknownSettings.push(row.key);
    if(!row.valid)invalidJsonSettings.push(row.key);
  }
  for(const [table,column,parent] of RELATIONS){
    if(!tables.includes(table)||!tables.includes(parent))continue;
    const join=tables.includes('tenants')?' AND p.tenant_id=c.tenant_id':'';
    const condition=`FROM ${quote(table)} c LEFT JOIN ${quote(parent)} p ON p.id=c.${quote(column)}${join} WHERE c.${quote(column)} IS NOT NULL AND p.id IS NULL`;
    const count=db.prepare('SELECT COUNT(*) AS n '+condition).get().n;
    if(count)orphans.push({table,column,parent,count,sampleIds:db.prepare('SELECT c.id '+condition+' LIMIT 20').all().map(r=>r.id)});
  }
  if(tables.includes('app_users')&&db.prepare("SELECT id FROM app_users WHERE role NOT IN ('admin','operator','viewer') LIMIT 1").get())errors.push('存在未知旧角色');
  if(unknownSettings.length)errors.push('存在未登记的settings键');
  if(invalidJsonSettings.length)errors.push('settings存在无效JSON');
  if(orphans.length)errors.push('存在孤立关联');
  return {counts,errors,unknownSettings,invalidJsonSettings,orphans,promotedAccount:admin?{id:admin.id,username:admin.username,enabled:!!admin.enabled,role:admin.role}:null};
}
export function requireStructure(db,username){const report=inspectStructure(db,username);if(report.errors.length)throw Error(report.errors.join('；'));return report;}
function displayUrl(value){try{const url=new URL(value);return url.origin+(url.pathname==='/'?'/':'/…')+(url.search?'?…':'');}catch{return '[无效URL，原值已隐藏]';}}
export async function precheckLinuxTenancy({databasePath,promoteUser,lookup,dnsTimeout=3000}){
  if(!databasePath)throw Error('必须明确指定数据库副本');
  const file=path.resolve(databasePath),stat=statSync(file);if(!stat.isFile())throw Error('数据库路径不是文件');
  const db=openTenantDatabase(file,{readOnly:true,immutable:true});
  try{
    const structure=inspectStructure(db,promoteUser),findings=[],dnsPoisoningDropped=[],checked=new Map();let checkedUrls=0;
    const defaultKeys=IMPLICIT_DEFAULTS.map(row=>row.key),scope='tenants' in structure.counts?"tenant_id='default' AND ":'';
    const present='settings' in structure.counts?db.prepare('SELECT key FROM settings WHERE '+scope+'key IN ('+defaultKeys.map(()=>'?').join(',')+')').all(...defaultKeys).map(row=>row.key):[];
    const implicitDefaults=missingImplicitDefaults(present);
    async function inspect(value,identity,purpose){
      if(typeof value!=='string'||!value.trim())return;
      checkedUrls++;const cacheKey=purpose+'\0'+createHash('sha256').update(value).digest('hex');
      let result=checked.get(cacheKey);
      if(!result){
        let timer;
        result=await Promise.race([publicTarget(value,{purpose,lookup}).then(target=>({status:'allowed',droppedAddresses:target.droppedAddresses}),error=>({status:error.code==='SSRF_BLOCKED'?'blocked':'unresolved',reason:error.code==='SSRF_BLOCKED'?'协议、域名或DNS地址不符合SSRF规则':'DNS检查未完成（无网页请求）',droppedAddresses:error.code==='SSRF_BLOCKED'?error.droppedAddresses:[]})),new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'unresolved',reason:'DNS检查超时（无网页请求）'}),dnsTimeout);})]).finally(()=>clearTimeout(timer));
        if(checked.size>=1024)checked.delete(checked.keys().next().value);
        checked.set(cacheKey,result);
      }
      if(result.droppedAddresses?.length)dnsPoisoningDropped.push({...identity,purpose,droppedAddresses:result.droppedAddresses});
      if(result.status!=='allowed')findings.push({...identity,purpose,url:displayUrl(value),status:result.status,reason:result.reason});
    }
    if('sources' in structure.counts)for(const row of db.prepare('SELECT id,name,url,content_url,deleted_batch FROM sources').iterate()){
      await inspect(row.url,{table:'sources',id:row.id,name:row.name,field:'url',softDeleted:!!row.deleted_batch},'collector');
      await inspect(row.content_url,{table:'sources',id:row.id,name:row.name,field:'content_url',softDeleted:!!row.deleted_batch},'collector');
    }
    if('settings' in structure.counts)for(const row of db.prepare("SELECT key,value FROM settings WHERE key IN ('drawSource','historySource','drawSocket','wecomPush')").iterate()){
      let value;try{value=JSON.parse(row.value);}catch{continue;}
      if(!value||typeof value!=='object')continue;
      const fields=row.key==='wecomPush'?['webhook']:['url','frameUrl','socketUrl','historyUrl'];
      for(const field of fields)await inspect(value[field],{table:'settings',key:row.key,field},row.key==='wecomPush'?'webhook':field==='socketUrl'?'draw-websocket':'draw-json');
    }
    for(const row of implicitDefaults)for(const field of ['url','frameUrl','socketUrl','webhook']){
      await inspect(row.defaultValue[field],{table:'settings',key:row.key,field,implicitDefault:true},field==='webhook'?'webhook':field==='socketUrl'?'draw-websocket':'draw-json');
    }
    const after=statSync(file);if(after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)throw Error('副本在预检期间发生变化，请使用停止且一致的副本');
    return {mode:'precheck',readOnly:true,databasePath:file,databaseBytes:stat.size,...structure,implicitDefaults,guardedTasks:GUARDED_TASKS,dnsPoisoningDropped,urlCheck:{checked:checkedUrls,dnsCacheEntries:checked.size,findings},readyForMigration:!structure.errors.length&&!findings.length,notes:['仅检查URL与DNS，不请求网页或发送Webhook；查询值/路径已脱敏','2001::/32污染地址单独记录并丢弃；其余非公网结果仍整体拒绝，且必须剩余公网候选','需要停止且无WAL/回滚日志的一致性副本；不自动checkpoint、不写备份、不创建锁文件']};
  }finally{db.close();}
}
