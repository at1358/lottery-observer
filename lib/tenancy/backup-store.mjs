import {mkdtempSync,rmSync,statSync,statfsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {openTenantDatabase} from './database.mjs';
import {encryptArchiveFile,decryptArchiveFile} from './archive.mjs';
import {BACKUP_FORMAT,BACKUP_POLICY_VERSION,FULL_BACKUP_TABLES,COPY_ORDER,createBackupDatabase,backupSchema,archiveTableSql,quoteBackup as q,backupFailure,validateBackupManifest} from './backup-schema.mjs';
import {PRIVATE_TABLES,TENANCY_SCHEMA_VERSION} from './tables.mjs';
import {backupTableHash} from './backup-hash.mjs';
import {backupSetting,pauseBackupSettings} from './backup-policy.mjs';
import {strictBackupJson,checkBackupSchema,validateBackupContent} from './backup-validation.mjs';
import {readLegacyBackup} from './backup-legacy.mjs';
import {captureRestoreManifest,sealRestoreManifest} from './restore-manifest.mjs';

function room(directory,bytes){const s=statfsSync(directory);if(BigInt(s.bavail)*BigInt(s.bsize)<BigInt(Math.ceil(bytes))+67108864n)throw backupFailure('DISK_SPACE');}
function attach(db,file){db.prepare('ATTACH DATABASE ? AS payload').run(pathToFileURL(path.resolve(file)).href+'?mode=ro');}
function clear(db){db.exec('PRAGMA foreign_keys=OFF');for(const table of [...COPY_ORDER].reverse())db.exec('DELETE FROM '+q(table));db.exec('PRAGMA foreign_keys=ON');}
function hashes(db,tables,schema,tenant){return Object.fromEntries(tables.map(t=>{const {maxBatchBytes:_,...result}=backupTableHash(db,t,schema,{tenantId:PRIVATE_TABLES.includes(t)?tenant:undefined,omitTenant:tenant!==undefined});return [t,result];}));}
function copy(db,tables,schema,{tenant,source='payload',remap}={}){
 for(const table of COPY_ORDER.filter(t=>tables.includes(t))){const columns=schema[table].map(c=>c.name),args=[],select=columns.map(c=>{if(c==='tenant_id'&&remap){args.push(remap);return '?';}return q(c);}).join(',');let where='';
  if(tenant!==undefined&&PRIVATE_TABLES.includes(table)){where=' WHERE tenant_id=?';args.push(tenant);}
  db.prepare('INSERT INTO '+q(table)+'('+columns.map(q).join(',')+') SELECT '+select+' FROM '+source+'.'+q(table)+where).run(...args);
 }
}
function scrub(db){
 for(const r of db.prepare('SELECT tenant_id,key FROM settings').iterate()){const value=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(r.tenant_id,r.key).value;strictBackupJson(db,value);if(!backupSetting(r.key,JSON.parse(value)))db.prepare('DELETE FROM settings WHERE tenant_id=? AND key=?').run(r.tenant_id,r.key);}
}
export function checkBackupPassphrase(value){if(typeof value!=='string'||value.length>1024||[...value].length<12)throw backupFailure('PASSPHRASE_LENGTH');}
export async function exportBackup({database,destination,scope,tenantId,passphrase,authorize=()=>{}}){
 checkBackupPassphrase(passphrase);if(!['tenant','full'].includes(scope)||scope==='tenant'&&(!tenantId||typeof tenantId!=='string'))throw backupFailure('SCOPE');
 const directory=path.dirname(destination);mkdirSync(directory,{recursive:true,mode:0o700});room(directory,statSync(database).size*2);const work=mkdtempSync(path.join(directory,'.export-')),payload=path.join(work,'payload.sqlite');let db,canonical;
 try{authorize();canonical=createBackupDatabase(path.join(work,'schema.sqlite'));const schema=backupSchema(canonical);canonical.close();canonical=null;db=openTenantDatabase(payload);db.exec('PRAGMA trusted_schema=OFF');attach(db,database);db.exec('BEGIN');
  const logicalBytes=db.prepare('PRAGMA payload.page_count').get().page_count*db.prepare('PRAGMA payload.page_size').get().page_size;room(directory,Math.max(logicalBytes,statSync(database).size)*2);
  for(const table of FULL_BACKUP_TABLES){const actual=db.prepare('PRAGMA payload.table_info('+q(table)+')').all();if(JSON.stringify(actual.map(c=>[c.name,c.type]))!==JSON.stringify(schema[table].map(c=>[c.name,c.type])))throw backupFailure('SOURCE_SCHEMA');}
  const tenant=scope==='tenant'?db.prepare("SELECT id,name FROM payload.tenants WHERE id=? AND status<>'importing'").get(tenantId):null;if(scope==='tenant'&&!tenant)throw backupFailure('TENANT_SCOPE');
  const tables=scope==='full'?FULL_BACKUP_TABLES:PRIVATE_TABLES;for(const table of tables)db.exec(archiveTableSql(table,schema[table]));
  // The attached source is read in one SQLite snapshot. SQL copies never build
  // a JavaScript array containing the database or a large table.
  for(const table of COPY_ORDER.filter(t=>tables.includes(t))){authorize();let filter='',args=[];if(PRIVATE_TABLES.includes(table)){filter=scope==='tenant'?' WHERE tenant_id=?':" WHERE tenant_id IN (SELECT id FROM payload.tenants WHERE status<>'importing')";if(scope==='tenant')args=[tenantId];}else if(table==='tenants')filter=" WHERE status<>'importing'";else if(table==='app_users')filter=" WHERE tenant_id IS NULL OR tenant_id IN (SELECT id FROM payload.tenants WHERE status<>'importing')";else if(table==='platform_state')filter=" WHERE key='auditRetentionDays'";
   const columns=schema[table].map(c=>q(c.name)).join(',');db.prepare('INSERT INTO '+q(table)+'('+columns+') SELECT '+columns+' FROM payload.'+q(table)+filter).run(...args);
  }db.exec('COMMIT; DETACH DATABASE payload; PRAGMA secure_delete=ON');scrub(db);db.exec('VACUUM');authorize();const manifest={format:BACKUP_FORMAT,schemaVersion:TENANCY_SCHEMA_VERSION,policyVersion:BACKUP_POLICY_VERSION,scope,createdAt:new Date().toISOString(),...(tenant?{sourceTenantId:tenant.id,sourceTenantName:tenant.name}:{}),tables:hashes(db,tables,schema,tenant?.id)};
  db.exec('CREATE TABLE _observer_backup(manifest TEXT)');db.prepare('INSERT INTO _observer_backup VALUES(?)').run(JSON.stringify(manifest));db.close();db=null;authorize();await encryptArchiveFile(payload,destination,passphrase);passphrase=undefined;authorize();return {scope,bytes:statSync(destination).size,tables:manifest.tables};
 }finally{try{db?.close();}catch{}try{canonical?.close();}catch{}rmSync(work,{recursive:true,force:true});}
}
async function legacyStage(stage,file,schema,authorize){
 const legacyTables=[...PRIVATE_TABLES,'app_users'],legacyColumns=new Map(); // Old columns are the reviewed current columns minus tenancy additions.
  for(const table of legacyTables)legacyColumns.set(table,schema[table].filter(c=>!['tenant_id','user_kind','template_id','permission_overrides','auth_revision','deleted_at'].includes(c.name)).map(c=>c.name));
 const counts=await readLegacyBackup(file,(table,row)=>{authorize();if(!legacyTables.includes(table))throw backupFailure('LEGACY_TABLES');const cols=Object.keys(row);if(cols.some(c=>!legacyColumns.get(table).includes(c)))throw backupFailure('FIELDS');for(const c of schema[table].filter(c=>legacyColumns.get(table).includes(c.name))){const v=row[c.name];if(v===undefined){if(c.notnull&&c.dflt_value===null)throw backupFailure('FIELDS');continue;}if(v===null){if(c.notnull)throw backupFailure('FIELD_TYPE');}else if(c.type==='INTEGER'?!Number.isSafeInteger(v):typeof v!=='string')throw backupFailure('FIELD_TYPE');}if(table==='app_users')return;const columns=['tenant_id',...cols];stage.prepare('INSERT INTO '+q(table)+'('+columns.map(q).join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run('legacy',...cols.map(c=>row[c]));},text=>strictBackupJson(stage,text));
 if(Object.keys(counts).some(t=>!legacyTables.includes(t)))throw backupFailure('LEGACY_TABLES');for(const table of PRIVATE_TABLES)if(stage.prepare('SELECT COUNT(*) n FROM '+q(table)+' WHERE tenant_id=?').get('legacy').n!==(counts[table]||0))throw backupFailure('FIELDS_OR_COUNTS');return counts;
}
// The only writes to a running database are in the final, new-tenant-only
// transaction. All schema, reference, JSON, URL and digest checks precede it.
export async function importBackup({database,file,passphrase,scope,name,restoreDestination,authorize=()=>{},lookup}){
 checkBackupPassphrase(passphrase);if(!['tenant','full'].includes(scope)||scope==='tenant'&&(typeof name!=='string'||!name.trim()||name.length>80))throw backupFailure('SCOPE');
 const parent=path.dirname(file);room(parent,statSync(file).size*6);const work=mkdtempSync(path.join(parent,'.import-')),plain=path.join(work,'plain.sqlite'),stageFile=path.join(work,'validated.sqlite');let stage,archive,target;
 try{authorize();stage=createBackupDatabase(stageFile);const schema=backupSchema(stage);clear(stage);const fd=readFileSyncHeader(file),encrypted=fd==='OBSENC01';let tables,manifest,sourceId,legacy=false;
  if(encrypted){await decryptArchiveFile(file,plain,passphrase);passphrase=undefined;authorize();archive=openTenantDatabase(plain,{readOnly:true,immutable:true});archive.exec('PRAGMA trusted_schema=OFF');checkBackupSchema(archive,schema,scope==='tenant'?PRIVATE_TABLES:FULL_BACKUP_TABLES);const meta=archive.prepare('SELECT manifest FROM _observer_backup LIMIT 2').all();if(meta.length!==1)throw backupFailure('MANIFEST');strictBackupJson(archive,meta[0].manifest);manifest=JSON.parse(meta[0].manifest);tables=validateBackupManifest(manifest,schema);if(manifest.scope!==scope)throw backupFailure('SCOPE');const actual=hashes(archive,tables,schema,scope==='tenant'?manifest.sourceTenantId:undefined);if(JSON.stringify(actual)!==JSON.stringify(manifest.tables))throw backupFailure('DIGEST');archive.close();archive=null;sourceId=manifest.sourceTenantId;attach(stage,plain);
   stage.exec('BEGIN');if(scope==='tenant')stage.prepare("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES(?,?,'importing','now','now')").run(sourceId,manifest.sourceTenantName);copy(stage,tables,schema);stage.exec('COMMIT; DETACH DATABASE payload');
  }else{passphrase=undefined;if(scope!=='tenant')throw backupFailure('LEGACY_TENANT_ONLY');legacy=true;sourceId='legacy';tables=PRIVATE_TABLES;stage.prepare("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('legacy','legacy','importing','now','now')").run();stage.exec('BEGIN');await legacyStage(stage,file,schema,authorize);stage.exec('COMMIT');}
  await validateBackupContent(stage,schema,{scope,sourceTenantId:sourceId,authorize,lookup});const verified=hashes(stage,tables,schema,sourceId);if(!legacy&&JSON.stringify(verified)!==JSON.stringify(manifest.tables))throw backupFailure('DIGEST');
  const id=scope==='tenant'?randomUUID():null;
  if(id)for(const table of PRIVATE_TABLES)for(const c of schema[table].filter(c=>['parsed','latest_parsed','first_verdict','first_complete_parsed','numbers','zodiacs','metadata','payload','value'].includes(c.name)))for(const row of stage.prepare('SELECT rowid n FROM '+q(table)+' WHERE '+q(c.name)+' IS NOT NULL').iterate()){
   const text=stage.prepare('SELECT '+q(c.name)+' v FROM '+q(table)+' WHERE rowid=?').get(row.n).v;
   for(const node of stage.prepare("SELECT fullkey FROM json_tree(?) WHERE key IN ('tenantId','tenant_id','activeTenantId') AND atom=?").iterate(text,sourceId))stage.prepare('UPDATE '+q(table)+' SET '+q(c.name)+'=json_set('+q(c.name)+',?,?) WHERE rowid=?').run(node.fullkey,id,row.n);
  }
  let paused;stage.exec('PRAGMA secure_delete=ON; BEGIN IMMEDIATE');try{scrub(stage);if(scope==='full')captureRestoreManifest(stage);paused=pauseBackupSettings(stage,sourceId);if(scope==='full')sealRestoreManifest(stage);stage.exec('COMMIT');}catch(error){stage.exec('ROLLBACK');throw error;}const safeHashes=hashes(stage,tables,schema,sourceId);stage.exec('VACUUM');authorize();
  if(scope==='full'){if(!restoreDestination)throw backupFailure('DESTINATION');stage.close();stage=null;mkdirSync(path.dirname(restoreDestination),{recursive:true,mode:0o700}); // No online replacement, and no overwrite of an existing file.
   const {copyFileSync,constants,chmodSync,linkSync,unlinkSync,fsyncSync}=await import('node:fs'),partial=restoreDestination+'.partial-'+randomUUID();try{copyFileSync(stageFile,partial,constants.COPYFILE_EXCL);chmodSync(partial,0o600);const fd=openSync(partial,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}authorize();linkSync(partial,restoreDestination);}finally{try{unlinkSync(partial);}catch{}}return {scope,legacy,verifiedTables:verified,restoredTables:safeHashes,paused,requiresOfflineActivation:true};
  }
  const created=new Date().toISOString();stage.close();stage=null;target=openTenantDatabase(database);attach(target,stageFile);authorize();target.exec('BEGIN IMMEDIATE');try{
   target.prepare("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES(?,?,'importing',?,?)").run(id,name.trim(),created,created);copy(target,tables,schema,{tenant:sourceId,remap:id});
   const restored=hashes(target,tables,schema,id);if(JSON.stringify(restored)!==JSON.stringify(safeHashes))throw backupFailure('COPY_DIGEST');authorize();target.prepare("UPDATE tenants SET status='active' WHERE id=? AND status='importing'").run(id);target.exec('COMMIT');return {scope,tenantId:id,legacy,verifiedTables:verified,restoredTables:restored,paused:{...paused,sample:paused.sample.map(r=>({...r,tenantId:id}))}};
  }catch(error){target.exec('ROLLBACK');throw error;}
 }catch(error){if(error.code?.startsWith('SQLITE')||!error.code)throw backupFailure('INVALID_ARCHIVE');throw error;}
 finally{for(const db of [stage,archive,target])try{db?.close();}catch{}rmSync(work,{recursive:true,force:true});}
}
import {openSync,readSync,closeSync} from 'node:fs';
function readFileSyncHeader(file){const fd=openSync(file,'r');try{const b=Buffer.alloc(8);readSync(fd,b,0,8,0);return b.toString();}finally{closeSync(fd);}}
