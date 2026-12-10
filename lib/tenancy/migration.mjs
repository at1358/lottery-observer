import {mkdirSync,existsSync,openSync,closeSync,unlinkSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {PRIVATE_TABLES,DEFAULT_TENANT_ID} from './tables.mjs';
import {ROLE_TEMPLATES} from './permissions.mjs';
import {encryptArchiveFile} from './archive.mjs';
import {openTenantDatabase} from './database.mjs';
import {requireStructure} from './precheck.mjs';
import {hashInventory,hashTable} from './table-hash.mjs';
import {IMPLICIT_DEFAULTS,missingImplicitDefaults} from './defaults.mjs';
import {DEFAULT_SCHEDULE} from '../legacy-defaults.mjs';
const migrationName='0009_linux_tenancy.sql';
const sqlFile=fileURLToPath(new URL('../../deploy/migrations/linux/0009_linux_tenancy.sql',import.meta.url));
function minInterval(db){
  const interval=db.prepare('SELECT MIN(interval) AS n FROM sources WHERE deleted_batch IS NULL').get().n;
  const row=db.prepare("SELECT value FROM settings WHERE key='collectionSchedule'").get(),schedule=row?JSON.parse(row.value):DEFAULT_SCHEDULE;
  const values=[interval,Number(schedule?.interval)].filter(v=>Number.isSafeInteger(v)&&v>=1);
  return values.length?Math.min(...values):60;
}
// Offline only. Hashes and streamed encryption keep memory independent of total
// database size. The application and tick must be stopped before invoking this.
export async function migrateLinuxTenancy({databasePath,backupDirectory,promoteUser,backupPassphrase,dryRun=true}){
  if(!databasePath||!backupDirectory||typeof promoteUser!=='string'||!promoteUser.trim())throw Error('必须明确指定数据库、备份目录及要提升的现有管理员账号');
  const databaseFile=path.resolve(databasePath);if(!existsSync(databaseFile))throw Error('数据库不存在；拒绝创建空数据库');
  const lock=databaseFile+'.tenancy-upgrade.lock',fd=openSync(lock,'wx',0o600);
  let db,rehearsal,rehearsalDirectory;
  try{
    db=openTenantDatabase(databaseFile);requireStructure(db,promoteUser);
    mkdirSync(path.resolve(backupDirectory),{recursive:true,mode:0o700});
    const backupPath=path.join(path.resolve(backupDirectory),`pre-tenancy-${randomUUID()}.obsenc`);
    rehearsalDirectory=mkdtempSync(path.join(tmpdir(),'observer-tenancy-'));
    const snapshotPath=path.join(rehearsalDirectory,'snapshot.sqlite'),version=db.prepare('PRAGMA data_version').get().data_version;
    db.prepare('VACUUM INTO ?').run(snapshotPath);
    await encryptArchiveFile(snapshotPath,backupPath,backupPassphrase);
    let target=db;if(dryRun){rehearsal=openTenantDatabase(snapshotPath);target=rehearsal;}
    target.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
    try{
      if(db.prepare('PRAGMA data_version').get().data_version!==version)throw Error('数据库仍有其他写入；停止应用与定时任务后再升级');
      const report=requireStructure(target,promoteUser),before=hashInventory(target),users=hashTable(target,'app_users'),minimum=minInterval(target);
      const defaultKeys=IMPLICIT_DEFAULTS.map(row=>row.key),implicitDefaults=missingImplicitDefaults(target.prepare('SELECT key FROM settings WHERE key IN ('+defaultKeys.map(()=>'?').join(',')+')').all(...defaultKeys).map(row=>row.key));
      const activePlans=prefix=>target.prepare("SELECT COUNT(*) AS n FROM settings WHERE substr(key,1,?)=? AND json_extract(value,'$.deletedAt') IS NULL").get(prefix.length,prefix).n;
      const limits={sources:target.prepare('SELECT COUNT(*) AS n FROM sources WHERE deleted_batch IS NULL').get().n,combinations:activePlans('combinationPlan:'),simulations:activePlans('simulationPlan:')};
      target.exec(readFileSync(sqlFile,'utf8'));
      const time=new Date().toISOString();
      for(const t of ROLE_TEMPLATES)target.prepare('INSERT INTO role_templates(id,name,permissions_json,revision,created_at) VALUES(?,?,?,1,?)').run(t.id,t.name,JSON.stringify(t.permissions),time);
      target.prepare("UPDATE app_users SET user_kind='platform_admin',tenant_id=NULL,template_id=NULL WHERE id=?").run(report.promotedAccount.id);
      target.prepare('INSERT INTO platform_state(key,value) VALUES(?,?)').run('auditRetentionDays','180');
      target.prepare('INSERT INTO platform_state(key,value) VALUES(?,?)').run('runtimeReadiness','"stage1-offline-only"');
      target.prepare('UPDATE tenants SET max_sources=?,max_combinations=?,max_simulations=?,min_collection_interval=? WHERE id=?').run(Math.max(100,limits.sources),Math.max(50,limits.combinations),Math.max(50,limits.simulations),minimum,DEFAULT_TENANT_ID);
      target.exec('CREATE TEMP TABLE migration_implicit_defaults(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
      for(const row of implicitDefaults)target.prepare('INSERT INTO temp.migration_implicit_defaults(key,value) VALUES(?,?)').run(row.key,JSON.stringify(row.defaultValue));
      target.exec(readFileSync(new URL('../../deploy/migrations/linux/0010_materialize_legacy_defaults.sql',import.meta.url),'utf8'));
      for(const row of implicitDefaults){
        const saved=target.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(DEFAULT_TENANT_ID,row.key);
        if(saved?.value!==JSON.stringify(row.defaultValue))throw Error('默认值固化校验失败：'+row.key);
      }
      const comparisons={};
      for(const table of PRIVATE_TABLES){
        const excludeKeys=table==='settings'?implicitDefaults.map(row=>row.key):[],after=hashTable(target,table,{tenantId:DEFAULT_TENANT_ID,columns:before[table].columns,excludeKeys});
        if(after.count!==before[table].count||after.sha256!==before[table].sha256)throw Error('迁移前后数据哈希不一致：'+table);
        comparisons[table]={count:after.count,sha256:after.sha256,batches:after.batches,maxBatchBytes:after.maxBatchBytes,...(excludeKeys.length?{excludedMaterializedKeys:excludeKeys}:{})};
      }
      if(hashTable(target,'app_users',{columns:users.columns}).sha256!==users.sha256)throw Error('原账号字段哈希不一致');
      if(target.prepare('PRAGMA foreign_key_check').get())throw Error('迁移后关联校验失败，已回滚');
      if(target.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('迁移后数据库完整性校验失败');
      target.prepare('INSERT INTO _schema_migrations(name,applied_at) VALUES(?,?)').run(migrationName,time);
      target.prepare('INSERT INTO _schema_migrations(name,applied_at) VALUES(?,?)').run('0010_materialize_legacy_defaults.sql',time);
      target.exec('COMMIT');
      const counts=Object.fromEntries(PRIVATE_TABLES.map(t=>[t,before[t].count]));
      return {dryRun,backupPath,promotedUser:promoteUser,defaultTenant:DEFAULT_TENANT_ID,counts,countsAfter:{...counts,settings:counts.settings+implicitDefaults.length},materializedDefaults:implicitDefaults,hashVerification:comparisons,sessionsRevoked:true,runtime:'stage1-offline-only'};
    }catch(error){target.exec('ROLLBACK');throw error;}finally{target.exec('PRAGMA foreign_keys=ON');}
  }finally{rehearsal?.close();db?.close();if(rehearsalDirectory)rmSync(rehearsalDirectory,{recursive:true,force:true});closeSync(fd);unlinkSync(lock);}
}
