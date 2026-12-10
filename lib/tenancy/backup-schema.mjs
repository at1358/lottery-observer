import {readdirSync,readFileSync} from 'node:fs';
import {openTenantDatabase} from './database.mjs';
import {PRIVATE_TABLES,TENANCY_SCHEMA_VERSION} from './tables.mjs';
export const BACKUP_FORMAT='period-observer-backup-v2',BACKUP_POLICY_VERSION=1;
export const FULL_BACKUP_TABLES=Object.freeze(['tenants','role_templates','app_users','platform_state','platform_audit_logs',...PRIVATE_TABLES]);
export const COPY_ORDER=Object.freeze(['tenants','role_templates','app_users','platform_state','folders','sources','draws','predictions','jobs','revisions','snapshots','collection_periods','settings','trash','platform_audit_logs']);
export const quoteBackup=value=>'"'+value.replaceAll('"','""')+'"';
export function createBackupDatabase(file){
 const db=openTenantDatabase(file);
 try{db.exec('CREATE TABLE _schema_migrations(name TEXT PRIMARY KEY,applied_at TEXT NOT NULL)');
  for(const name of readdirSync(new URL('../../drizzle/',import.meta.url)).filter(n=>/^000[0-8].*\.sql$/.test(n)).sort()){
   db.exec(readFileSync(new URL('../../drizzle/'+name,import.meta.url),'utf8'));db.prepare('INSERT INTO _schema_migrations VALUES(?,?)').run(name,'2000-01-01T00:00:00.000Z');
  }
  db.exec('PRAGMA foreign_keys=OFF');db.exec(readFileSync(new URL('../../deploy/migrations/linux/0009_linux_tenancy.sql',import.meta.url),'utf8'));
  db.exec('CREATE TEMP TABLE migration_implicit_defaults(key TEXT PRIMARY KEY,value TEXT NOT NULL)');db.exec(readFileSync(new URL('../../deploy/migrations/linux/0010_materialize_legacy_defaults.sql',import.meta.url),'utf8'));
  for(const name of ['0009_linux_tenancy.sql','0010_materialize_legacy_defaults.sql'])db.prepare('INSERT INTO _schema_migrations VALUES(?,?)').run(name,'2000-01-01T00:00:00.000Z');
  db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF');return db;
 }catch(error){db.close();throw error;}
}
export function backupSchema(db){return Object.fromEntries(FULL_BACKUP_TABLES.map(table=>[table,db.prepare('PRAGMA table_info('+quoteBackup(table)+')').all()]));}
export function archiveTableSql(table,columns){const pk=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>quoteBackup(c.name));return 'CREATE TABLE '+quoteBackup(table)+' ('+columns.map(c=>quoteBackup(c.name)+' '+c.type+(c.notnull?' NOT NULL':'')).concat(pk.length?['PRIMARY KEY('+pk.join(',')+')']:[]).join(',')+')';}
export function backupFailure(code='INVALID_ARCHIVE'){return Object.assign(Error('备份校验未通过（'+code+'）'),{code,status:422});}
export function validateBackupManifest(value,schema){
 const keys=['format','schemaVersion','policyVersion','scope','createdAt','sourceTenantId','sourceTenantName','tables'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k))||value.format!==BACKUP_FORMAT||value.schemaVersion!==TENANCY_SCHEMA_VERSION||value.policyVersion!==BACKUP_POLICY_VERSION||!['full','tenant'].includes(value.scope)||!Number.isFinite(Date.parse(value.createdAt)))throw backupFailure('MANIFEST');
 if(value.scope==='tenant'&&(typeof value.sourceTenantId!=='string'||!value.sourceTenantId||value.sourceTenantId.length>1024||typeof value.sourceTenantName!=='string'||value.sourceTenantName.length>80))throw backupFailure('TENANT_SCOPE');
 if(value.scope==='full'&&('sourceTenantId' in value||'sourceTenantName' in value))throw backupFailure('TENANT_SCOPE');
 const tables=value.scope==='full'?FULL_BACKUP_TABLES:PRIVATE_TABLES;
 if(!value.tables||Object.keys(value.tables).length!==tables.length||Object.keys(value.tables).some(t=>!tables.includes(t)))throw backupFailure('TABLES');
 for(const table of tables){const item=value.tables[table];if(!item||Object.keys(item).some(k=>!['columns','count','sha256'].includes(k))||JSON.stringify(item.columns)!==JSON.stringify(schema[table].map(c=>c.name))||!Number.isSafeInteger(item.count)||item.count<0||!/^[a-f0-9]{64}$/.test(item.sha256))throw backupFailure('FIELDS_OR_COUNTS');}
 return tables;
}
