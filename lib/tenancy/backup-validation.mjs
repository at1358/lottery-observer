import {PRIVATE_TABLES} from './tables.mjs';
import {backupFailure,quoteBackup,FULL_BACKUP_TABLES} from './backup-schema.mjs';
import {effectivePermissions} from './permissions.mjs';
import {registeredSetting} from './settings-registry.mjs';
import {publicTarget} from './ssrf.mjs';
const JSON_COLUMNS={predictions:['parsed','latest_parsed','first_verdict','first_complete_parsed'],draws:['numbers','zodiacs'],revisions:['metadata'],trash:['payload'],settings:['value'],role_templates:['permissions_json'],app_users:['permission_overrides'],platform_state:['value'],platform_audit_logs:['metadata']};
const REF_TABLE={sourceId:'sources',source_id:'sources',baseSourceId:'sources',folderId:'folders',folder_id:'folders',parent_id:'folders'};
const REF_PLAN={combinationId:'combinationPlan:',simulationId:'simulationPlan:',customMaterialId:'customMaterialPlan:',baseCustomMaterialId:'customMaterialPlan:',materialId:'customMaterialPlan:',ruleId:'sourceAlertRule:'};
export function strictBackupJson(db,text){
 if(typeof text!=='string'||Buffer.byteLength(text)>64*1024*1024||!db.prepare('SELECT json_valid(?) AS ok').get(text).ok)throw backupFailure('JSON');
 if(db.prepare('SELECT 1 FROM json_tree(?) WHERE key IS NOT NULL GROUP BY fullkey HAVING COUNT(*)>1 LIMIT 1').get(text))throw backupFailure('DUPLICATE_JSON_FIELD');
}
export function checkBackupSchema(db,schema,tables){
 const allowed=new Set([...tables,'_observer_backup']);
 for(const entry of db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT GLOB 'sqlite_*'").iterate())if(entry.type!=='table'||!allowed.has(entry.name)||!/^CREATE TABLE /i.test(entry.sql||''))throw backupFailure('TABLES');
 if(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*'").get().n!==allowed.size)throw backupFailure('TABLES');
 const metadata=db.prepare('PRAGMA table_xinfo(_observer_backup)').all();if(metadata.length!==1||metadata[0].hidden||metadata[0].name!=='manifest'||metadata[0].type!=='TEXT')throw backupFailure('MANIFEST');
 for(const table of tables){const columns=db.prepare('PRAGMA table_xinfo('+quoteBackup(table)+')').all();if(columns.some(c=>c.hidden)||JSON.stringify(columns.map(c=>[c.name,c.type]))!==JSON.stringify(schema[table].map(c=>[c.name,c.type])))throw backupFailure('FIELDS');}
}
// Executed only against the isolated canonical validation database. It contains
// one tenant for a tenant archive, so no guessed ID can resolve in another tenant.
export async function validateBackupContent(db,schema,{scope,sourceTenantId,authorize,lookup}={}){
 const tables=scope==='full'?FULL_BACKUP_TABLES:PRIVATE_TABLES;
 if(db.prepare('PRAGMA foreign_key_check').get())throw backupFailure('FOREIGN_KEY');
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw backupFailure('INTEGRITY');
 if(db.prepare("SELECT id FROM tenants WHERE status NOT IN ('active','disabled')").get()&&scope==='full')throw backupFailure('TENANT_STATUS');
 const refs=new Map(),urls=new Map();
 const has=(tenant,table,id)=>{if(typeof id!=='string'||id.length>1024)throw backupFailure('REFERENCE');const key=JSON.stringify([tenant,table,id]);if(refs.has(key))return refs.get(key);let result;if(table.endsWith(':'))result=!!db.prepare('SELECT 1 FROM settings WHERE tenant_id=? AND key=?').get(tenant,table+id);else result=!!db.prepare('SELECT 1 FROM '+quoteBackup(table)+' WHERE tenant_id=? AND id=?').get(tenant,id);if(refs.size>=4096)refs.delete(refs.keys().next().value);refs.set(key,result);return result;};
 async function url(value,purpose){if(value===null||value===undefined||value==='')return;if(typeof value!=='string'||value.length>4096)throw backupFailure('URL_POLICY');const key=purpose+'\0'+value;if(urls.has(key))return;let timer;try{await Promise.race([publicTarget(value,{purpose,lookup}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(backupFailure('URL_POLICY')),3000);})]);}catch{throw backupFailure('URL_POLICY');}finally{clearTimeout(timer);}if(urls.size>=1024)urls.delete(urls.keys().next().value);urls.set(key,true);}
 for(const table of tables){authorize();const q=quoteBackup(table),info=schema[table];
  if(scope==='tenant'&&db.prepare('SELECT 1 FROM '+q+' WHERE tenant_id<>? LIMIT 1').get(sourceTenantId))throw backupFailure('TENANT_SCOPE');
  for(const column of info){const type=column.type==='INTEGER'?'integer':'text';if(db.prepare('SELECT 1 FROM '+q+' WHERE '+quoteBackup(column.name)+' IS NOT NULL AND typeof('+quoteBackup(column.name)+')<>? LIMIT 1').get(type))throw backupFailure('FIELD_TYPE');}
  for(const column of JSON_COLUMNS[table]||[]){
   const json=quoteBackup(column),rows=db.prepare('SELECT rowid AS n'+(PRIVATE_TABLES.includes(table)?',tenant_id':'')+(table==='settings'?',key':'')+' FROM '+q+' WHERE '+json+' IS NOT NULL');
   for(const row of rows.iterate()){
    if(db.prepare('SELECT length(CAST('+json+' AS BLOB)) n FROM '+q+' WHERE rowid=?').get(row.n).n>64*1024*1024)throw backupFailure('JSON_TOO_LARGE');
    const cell=db.prepare('SELECT '+json+' AS value FROM '+q+' WHERE rowid=?').get(row.n).value;strictBackupJson(db,cell);
    if(table==='draws'&&db.prepare('SELECT json_type(?) t').get(cell).t!=='array')throw backupFailure('JSON');
    if(!PRIVATE_TABLES.includes(table))continue;
    const nodes=db.prepare("SELECT key,atom,type,fullkey FROM json_tree(?) WHERE key IN ('tenantId','tenant_id','activeTenantId','sourceId','source_id','baseSourceId','folderId','folder_id','parent_id','combinationId','simulationId','customMaterialId','baseCustomMaterialId','materialId','ruleId')");
    for(const node of nodes.iterate(cell)){
     if(node.type==='null'||node.atom==='')continue;if(node.type!=='text')throw backupFailure('REFERENCE');if(['tenantId','tenant_id','activeTenantId'].includes(node.key)){if(node.atom!==row.tenant_id)throw backupFailure('TENANT_SCOPE');continue;}
     const parent=REF_TABLE[node.key]||REF_PLAN[node.key];if(parent&&!has(row.tenant_id,parent,node.atom))throw backupFailure('REFERENCE');
    }
    for(const node of db.prepare("SELECT a.key,a.type,c.atom,c.type AS childType FROM json_tree(?) a LEFT JOIN json_tree(?) c ON c.parent=a.id WHERE a.key IN ('sourceIds','folderIds','customMaterialIds')").iterate(cell,cell)){const target={sourceIds:'sources',folderIds:'folders',customMaterialIds:'customMaterialPlan:'}[node.key];if(node.type!=='array'||node.childType!==null&&(node.childType!=='text'||!has(row.tenant_id,target,node.atom)))throw backupFailure('REFERENCE');}
    if(table==='settings'){
     if(!registeredSetting(row.key))throw backupFailure('UNKNOWN_SETTING');
     for(const prefix of ['customMaterialPlan:','combinationPlan:','simulationPlan:','sourceAlertRule:'])if(row.key.startsWith(prefix)){const id=db.prepare("SELECT json_extract(?,'$.id') id").get(cell).id;if(id!==row.key.slice(prefix.length))throw backupFailure('REFERENCE');}
     if(['drawSource','historySource','drawSocket'].includes(row.key))for(const name of ['url','frameUrl','socketUrl','historyUrl'])await url(db.prepare('SELECT json_extract(?,?) v').get(cell,'$.'+name).v,name==='socketUrl'?'draw-websocket':'draw-json');
     if(row.key==='wecomPush')await url(db.prepare("SELECT json_extract(?,'$.webhook') v").get(cell).v,'webhook');
    }
   }
  }
 }
 for(const row of db.prepare('SELECT url,content_url FROM sources').iterate()){authorize();await url(row.url,'collector');await url(row.content_url,'collector');}
 if(scope==='full'){
  for(const row of db.prepare('SELECT permissions_json FROM role_templates').iterate()){if(row.permissions_json.length>65536)throw backupFailure('PERMISSIONS');try{effectivePermissions(JSON.parse(row.permissions_json));}catch{throw backupFailure('PERMISSIONS');}}
  for(const row of db.prepare('SELECT u.permission_overrides,t.permissions_json FROM app_users u JOIN role_templates t ON t.id=u.template_id').iterate())try{effectivePermissions(JSON.parse(row.permissions_json),JSON.parse(row.permission_overrides));}catch{throw backupFailure('PERMISSIONS');}
  if(!db.prepare("SELECT 1 FROM app_users WHERE user_kind='platform_admin' AND enabled=1 AND deleted_at IS NULL").get())throw backupFailure('PLATFORM_IDENTITY');
  if(db.prepare("SELECT 1 FROM app_users WHERE role NOT IN ('admin','operator','viewer') OR enabled NOT IN (0,1)").get())throw backupFailure('PLATFORM_IDENTITY');
  if(db.prepare("SELECT 1 FROM platform_state WHERE key<>'auditRetentionDays'").get())throw backupFailure('PLATFORM_STATE');
 }
}
