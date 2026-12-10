import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, existsSync, openSync, closeSync, unlinkSync, readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {PRIVATE_TABLES, DEFAULT_TENANT_ID} from './tables.mjs';
import {ROLE_TEMPLATES} from './permissions.mjs';
import {registeredSetting} from './settings-registry.mjs';
import {encryptArchive} from './archive.mjs';

const migrationName = '0009_linux_tenancy.sql';
const sqlFile = fileURLToPath(new URL('../../deploy/migrations/linux/0009_linux_tenancy.sql', import.meta.url));
const quote = value => '"' + value.replaceAll('"', '""') + '"';
function inventory(db) {
  return Object.fromEntries(PRIVATE_TABLES.map(table => [table,
    db.prepare(`SELECT rowid,* FROM ${quote(table)} ORDER BY rowid`).all()]));
}
function preflight(db, username) {
  const applied = db.prepare('SELECT name FROM _schema_migrations ORDER BY name').all().map(r => r.name);
  if (applied.includes(migrationName) || db.prepare("SELECT name FROM sqlite_master WHERE name='tenants'").get()) throw Error('数据库已经升级；不能重复执行0009');
  if (!applied.includes('0008_first_complete_prediction.sql')) throw Error('必须先完成旧版0000–0008迁移');
  const admin = db.prepare('SELECT * FROM app_users WHERE username=? AND enabled=1 AND role=?').get(username, 'admin');
  if (!admin) throw Error('指定账号不是已启用的现有管理员；不创建默认账号');
  const unknown = db.prepare('SELECT key FROM settings').all().filter(r => !registeredSetting(r.key));
  if (unknown.length) throw Error('存在未登记的settings键，请先核对：' + unknown.map(r => r.key).join(', '));
  for (const row of db.prepare('SELECT key,value FROM settings').all()) {
    try { JSON.parse(row.value); } catch { throw Error('settings不是有效JSON：' + row.key); }
  }
  for (const table of ['app_users']) if (db.prepare(`SELECT id FROM ${table} WHERE role NOT IN ('admin','operator','viewer') LIMIT 1`).get()) throw Error('存在未知旧角色');
  // Never repair or discard orphaned evidence implicitly during an upgrade.
  const references = [['sources','folder_id','folders'],['folders','parent_id','folders'],['predictions','source_id','sources'],['snapshots','source_id','sources'],['jobs','source_id','sources'],['collection_periods','source_id','sources'],['revisions','prediction_id','predictions']];
  for (const [table, column, parent] of references) {
    if (db.prepare(`SELECT c.id FROM ${quote(table)} c LEFT JOIN ${quote(parent)} p ON p.id=c.${quote(column)} WHERE c.${quote(column)} IS NOT NULL AND p.id IS NULL LIMIT 1`).get()) throw Error(`存在孤立关联：${table}.${column}，请核对后重试`);
  }
  return {admin, before: inventory(db)};
}

// Offline only. SQLite's consistent snapshot includes WAL contents; a raw file
// copy would not. The application and tick must be stopped before invoking this.
export function migrateLinuxTenancy({databasePath, backupDirectory, promoteUser, backupPassphrase, dryRun = true}) {
  if (!databasePath || !backupDirectory || promoteUser !== 'admin') throw Error('必须明确指定数据库、备份目录及现有admin账号');
  const databaseFile = path.resolve(databasePath);
  if (!existsSync(databaseFile)) throw Error('数据库不存在；拒绝创建空数据库');
  const lock = databaseFile + '.tenancy-upgrade.lock';
  const fd = openSync(lock, 'wx', 0o600);
  let db, rehearsal, rehearsalDirectory;
  try {
    db = new DatabaseSync(databaseFile);
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
    preflight(db, promoteUser);
    mkdirSync(path.resolve(backupDirectory), {recursive:true, mode:0o700});
    const backupPath = path.join(path.resolve(backupDirectory), `pre-tenancy-${randomUUID()}.obsenc`);
    rehearsalDirectory=mkdtempSync(path.join(tmpdir(),'observer-tenancy-'));
    const snapshotPath=path.join(rehearsalDirectory,'snapshot.sqlite');
    const version = db.prepare('PRAGMA data_version').get().data_version;
    db.prepare('VACUUM INTO ?').run(snapshotPath);
    writeFileSync(backupPath,encryptArchive(readFileSync(snapshotPath),backupPassphrase),{flag:'wx',mode:0o600});
    let target = db;
    if (dryRun) {
      rehearsal = new DatabaseSync(snapshotPath); target = rehearsal;
    }
    target.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
    try {
      if (db.prepare('PRAGMA data_version').get().data_version !== version) throw Error('数据库仍有其他写入；停止应用与定时任务后再升级');
      const {admin, before} = preflight(target, promoteUser);
      target.exec(readFileSync(sqlFile, 'utf8'));
      const time = new Date().toISOString();
      for (const t of ROLE_TEMPLATES) target.prepare('INSERT INTO role_templates(id,name,permissions_json,revision,created_at) VALUES(?,?,?,1,?)').run(t.id,t.name,JSON.stringify(t.permissions),time);
      target.prepare("UPDATE app_users SET user_kind='platform_admin',tenant_id=NULL,template_id=NULL WHERE id=?").run(admin.id);
      target.prepare('INSERT INTO platform_state(key,value) VALUES(?,?)').run('auditRetentionDays','180');
      target.prepare('INSERT INTO platform_state(key,value) VALUES(?,?)').run('runtimeReadiness','"stage1-offline-only"');
      const sources = before.sources.filter(r => !r.deleted_batch);
      const activePlans = prefix => before.settings.filter(r => r.key.startsWith(prefix) && !JSON.parse(r.value)?.deletedAt).length;
      target.prepare('UPDATE tenants SET max_sources=?,max_combinations=?,max_simulations=?,min_collection_interval=? WHERE id=?').run(Math.max(100,sources.length),Math.max(50,activePlans('combinationPlan:')),Math.max(50,activePlans('simulationPlan:')),sources.reduce((minimum,s)=>Math.min(minimum,Math.max(1,s.interval)),60),DEFAULT_TENANT_ID);
      for (const table of PRIVATE_TABLES) {
        const after = target.prepare(`SELECT rowid,* FROM ${quote(table)} WHERE tenant_id=? ORDER BY rowid`).all(DEFAULT_TENANT_ID).map(row => {
          const copy = {...row}; delete copy.tenant_id; return copy;
        });
        if (JSON.stringify(after) !== JSON.stringify(before[table])) throw Error('迁移前后数据不一致：' + table);
      }
      if (target.prepare('PRAGMA foreign_key_check').all().length) throw Error('迁移后关联校验失败，已回滚');
      if (target.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('迁移后数据库完整性校验失败');
      target.prepare('INSERT INTO _schema_migrations(name,applied_at) VALUES(?,?)').run(migrationName,time);
      target.exec('COMMIT');
      return {dryRun, backupPath, promotedUser: promoteUser, defaultTenant:DEFAULT_TENANT_ID, counts:Object.fromEntries(PRIVATE_TABLES.map(t=>[t,before[t].length])), sessionsRevoked:true, runtime:'stage1-offline-only'};
    } catch (error) { target.exec('ROLLBACK'); throw error; }
    finally { target.exec('PRAGMA foreign_keys=ON'); }
  } finally { rehearsal?.close(); db?.close(); if(rehearsalDirectory)rmSync(rehearsalDirectory,{recursive:true,force:true}); closeSync(fd); unlinkSync(lock); }
}
