import {createHash,randomUUID} from 'node:crypto';
import {pausePaths} from './backup-policy.mjs';
import {IMPLICIT_DEFAULTS} from './defaults.mjs';
export const RESTORE_TABLES=Object.freeze(['_restore_sources','_restore_settings','_restore_tenants']);
export const rowDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function restoreManifestDigest(db){const hash=createHash('sha256');for(const t of RESTORE_TABLES){hash.update(t+'\n');for(const r of db.prepare('SELECT * FROM '+t+' ORDER BY '+(t==='_restore_tenants'?'tenant_id':t==='_restore_sources'?'tenant_id,source_id':'tenant_id,setting_key')).iterate()){const {completed_at:_,...stable}=r;hash.update(JSON.stringify(stable)+'\n');}}return hash.digest('hex');}
// Called ONLY for a validated full restore, before pausing anything. This
// private inventory is not an API table and is never created by tenant import.
export function captureRestoreManifest(db){
 db.exec(`CREATE TABLE _restore_manifest(id TEXT PRIMARY KEY,version INTEGER NOT NULL,scope TEXT NOT NULL,created_at TEXT NOT NULL,digest TEXT);
 CREATE TABLE _restore_sources(tenant_id TEXT NOT NULL,source_id TEXT NOT NULL,enabled INTEGER NOT NULL,next_run TEXT,paused_digest TEXT,PRIMARY KEY(tenant_id,source_id),FOREIGN KEY(tenant_id) REFERENCES tenants(id));
 CREATE TABLE _restore_settings(tenant_id TEXT NOT NULL,setting_key TEXT NOT NULL,key_existed INTEGER NOT NULL,flags TEXT NOT NULL,original_value TEXT,paused_digest TEXT,PRIMARY KEY(tenant_id,setting_key),FOREIGN KEY(tenant_id) REFERENCES tenants(id));
 CREATE TABLE _restore_tenants(tenant_id TEXT PRIMARY KEY,completed_at TEXT,FOREIGN KEY(tenant_id) REFERENCES tenants(id));`);
 db.prepare("INSERT INTO _restore_manifest VALUES(?,2,'full',?,NULL)").run(randomUUID(),new Date().toISOString());
 db.exec('INSERT INTO _restore_sources(tenant_id,source_id,enabled,next_run) SELECT tenant_id,id,enabled,next_run FROM sources; INSERT INTO _restore_tenants(tenant_id) SELECT id FROM tenants');
 const insert=db.prepare('INSERT INTO _restore_settings(tenant_id,setting_key,key_existed,flags,original_value) VALUES(?,?,?,?,?)');
 for(const row of db.prepare('SELECT tenant_id,key,value FROM settings ORDER BY tenant_id,key').iterate()){const paths=pausePaths(row.key);if(!paths.length)continue;const value=JSON.parse(row.value);const flags=paths.map(path=>{const parts=path.slice(2).split('.');let object=value;for(const part of parts.slice(0,-1))object=object?.[part];const present=!!object&&Object.hasOwn(object,parts.at(-1));return {path,present,...present?{value:object[parts.at(-1)]}:{}};});insert.run(row.tenant_id,row.key,1,JSON.stringify(flags),row.value);}
 const defaults=[...IMPLICIT_DEFAULTS.filter(row=>typeof row.defaultValue.enabled==='boolean').map(row=>row.key),'drawSource'];
 for(const t of db.prepare('SELECT id FROM tenants').iterate())for(const key of defaults)if(!db.prepare('SELECT 1 FROM settings WHERE tenant_id=? AND key=?').get(t.id,key))insert.run(t.id,key,0,'[]',null);
}
export function sealRestoreManifest(db){
 for(const r of db.prepare('SELECT tenant_id,source_id FROM _restore_sources').iterate())db.prepare('UPDATE _restore_sources SET paused_digest=? WHERE tenant_id=? AND source_id=?').run(rowDigest(db.prepare('SELECT * FROM sources WHERE tenant_id=? AND id=?').get(r.tenant_id,r.source_id)),r.tenant_id,r.source_id);
 for(const r of db.prepare('SELECT tenant_id,setting_key FROM _restore_settings').iterate())db.prepare('UPDATE _restore_settings SET paused_digest=? WHERE tenant_id=? AND setting_key=?').run(rowDigest(db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(r.tenant_id,r.setting_key)),r.tenant_id,r.setting_key);
 db.prepare('UPDATE _restore_manifest SET digest=?').run(restoreManifestDigest(db));
}
