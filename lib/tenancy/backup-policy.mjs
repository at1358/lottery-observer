import {registeredSetting} from './settings-registry.mjs';
import {IMPLICIT_DEFAULTS} from './defaults.mjs';
import {backupFailure} from './backup-schema.mjs';
export const VOLATILE_SETTINGS=Object.freeze(['scheduler','drawSync','historySync','drawSocket','drawScheduleState','wecomPushState','wecomDrawRefresh','wecomTestLease','customMaterialScheduleState','customMaterialScheduleLease','probabilityForecastCurrent','probabilityForecastRuntime','probabilityForecastLease','tenantTickLease','tenantTickState']);
export const VOLATILE_PREFIXES=Object.freeze(['tenantTickLease:','tenantTickState:','combinationLease:','combinationRuntime:','simulationLease:','simulationRuntime:','sourceAlertRuntime:']);
export function backupSetting(key,value){if(!registeredSetting(key))throw backupFailure('UNKNOWN_SETTING');if(VOLATILE_SETTINGS.includes(key)||VOLATILE_PREFIXES.some(prefix=>key.startsWith(prefix)))return false;if(/^(wecomDelivery|sourceAlertDelivery|combinationDelivery|combinationFailureDelivery):/.test(key)&&['sending','pending'].includes(value?.status))return false;return true;}
export function pausePaths(key){if(['collectionSchedule','drawSchedule','drawSource','historySource','customMaterialSchedule','probabilityForecastSchedule','wecomPush'].includes(key)||key.startsWith('sourceAlertRule:'))return ['$.enabled'];if(key.startsWith('combinationPlan:'))return ['$.calculation.enabled','$.push.enabled'];if(key.startsWith('simulationPlan:'))return ['$.schedule.enabled'];return [];}
export function pauseBackupSettings(db,tenantId){
 const changes=[],args=tenantId===undefined?[]:[tenantId],where=tenantId===undefined?'':' WHERE tenant_id=?';let count=0;
 const record=value=>{count++;if(changes.length<256)changes.push(value);};
 const sourceCount=Number(db.prepare('UPDATE sources SET enabled=0,next_run=NULL'+where).run(...args).changes);
 const rows=db.prepare('SELECT tenant_id,key FROM settings'+where).iterate(...args);
 for(const row of rows){const paths=pausePaths(row.key);
  if(paths.length){db.prepare('UPDATE settings SET value=json_set(value,'+paths.map(()=>"?,json('false')").join(',')+') WHERE tenant_id=? AND key=?').run(...paths,row.tenant_id,row.key);record({tenantId:row.tenant_id,key:row.key});}
 }
 const tenants=tenantId===undefined?db.prepare('SELECT id FROM tenants').iterate():[{id:tenantId}];
 for(const t of tenants){for(const row of IMPLICIT_DEFAULTS.filter(r=>typeof r.defaultValue.enabled==='boolean')){const disabled=row.key==='historySource'?{enabled:false}:{...row.defaultValue,enabled:false};const result=db.prepare('INSERT OR IGNORE INTO settings(tenant_id,key,value) VALUES(?,?,?)').run(t.id,row.key,JSON.stringify(disabled));if(result.changes)record({tenantId:t.id,key:row.key,materialized:true});}if(db.prepare("INSERT OR IGNORE INTO settings(tenant_id,key,value) VALUES(?,'drawSource','{\"enabled\":false}')").run(t.id).changes)record({tenantId:t.id,key:'drawSource',materialized:true});}
 return {sources:sourceCount,count,sample:changes,truncated:count>changes.length};
}
