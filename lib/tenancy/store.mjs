import {PRIVATE_TABLES} from './tables.mjs';
import {registeredSetting,emptyTenantSetting} from './settings-registry.mjs';
import {validateContext,contextIdentity,denied,audit} from './context.mjs';

const menu={sources:'sources',predictions:'materials',draws:'draws',jobs:'logs',revisions:'materials',snapshots:'materials',collection_periods:'materials',folders:'directory',trash:'trash'};
const identifier=value=>'"'+value.replaceAll('"','""')+'"';
function tableInfo(db,table){
  if(!PRIVATE_TABLES.includes(table))throw denied('不允许访问平台表');
  return db.prepare(`PRAGMA table_info(${identifier(table)})`).all().map(c=>c.name);
}
export function settingMenu(key,{db,tenantId,value}={}){
  if(key==='overviewDisplay')return 'overview';
  if(key.startsWith('sourceNavigation:'))return 'sources';
  if(/^sourceReference/.test(key))return 'reference';
  if(key.startsWith('purgedPeriod:'))return 'materials';
  if(/^(combination)/.test(key)){
    const id=key.split(':')[1],stored=db?.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(tenantId,'combinationPlan:'+id);
    const plan=stored?JSON.parse(stored.value):key.startsWith('combinationPlan:')?value:null;
    if(!plan)throw denied('组合不存在',404);
    if(stored&&value!==undefined&&key.startsWith('combinationPlan:')&&(plan.workspace==='quick')!==(value?.workspace==='quick'))throw denied('不能伪造workspace');
    return plan.workspace==='quick'?'quick':'combinations';
  }
  if(/^(simulation)/.test(key))return 'simulation';
  if(/^(customMaterial)/.test(key))return 'custom';
  if(/^(sourceAlert)/.test(key))return 'alerts';
  if(/^(wecom)/.test(key))return 'wecom';
  if(/^(costLedger)/.test(key))return 'cost';
  if(/^(probabilityForecast)/.test(key))return 'forecast';
  if(/^(numberReference|rules)/.test(key))return 'reference';
  if(/^(draw|history|expectedDrawPeriods)/.test(key))return 'draws';
  if(/^ranking/.test(key))return 'ranking';
  return 'settings';
}
function active(value){return !value?.deletedAt;}
function quota(db,tenant,table,record,previous){
  let prefix,limit;
  if(table==='sources'){
    if(!Number.isSafeInteger(record.interval??60)||(record.interval??60)<tenant.min_collection_interval)throw denied('采集间隔小于租户下限或格式无效',422);
    if(!record.deleted_batch && (!previous || previous.deleted_batch)){
      const count=db.prepare('SELECT COUNT(*) AS n FROM sources WHERE tenant_id=? AND deleted_batch IS NULL').get(tenant.id).n;
      if(count>=tenant.max_sources)throw denied('来源数量已达租户上限',409);
    }
    return;
  }
  if(table!=='settings')return;
  if(record.key.startsWith('combinationPlan:')){prefix='combinationPlan:';limit=tenant.max_combinations;}
  if(record.key.startsWith('simulationPlan:')){prefix='simulationPlan:';limit=tenant.max_simulations;}
  const value=JSON.parse(record.value);
  if(record.key==='collectionSchedule' && value.interval!==undefined && value.interval<tenant.min_collection_interval)throw denied('采集间隔小于租户下限',422);
  if(prefix && active(value) && (!previous || !active(JSON.parse(previous.value)))){
    const count=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND substr(key,1,?)=?').all(tenant.id,prefix.length,prefix).filter(r=>active(JSON.parse(r.value))).length;
    if(count>=limit)throw denied('方案数量已达租户上限',409);
  }
}
// This is an internal repository, never an API response serializer. Services
// must redact secrets before returning config. No caller-supplied SQL is accepted.
export function tenantStore(db,context){
  function access(table,action){tableInfo(db,table);if(table==='settings')throw denied('settings须使用专用方法');return validateContext(db,context,{write:action!=='view',permission:`${menu[table]}.${action}`});}
  function log(state,action,resource){if(state.superadmin)audit(db,state.user.id,state.tenantId,action,resource);}
  function transact(body){db.exec('BEGIN IMMEDIATE');try{const result=body();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
  function validateRecord(table,record){const columns=tableInfo(db,table);if(!record || Object.keys(record).some(k=>k==='tenant_id'||!columns.includes(k)))throw denied('不能指定租户或未知字段');}
  return Object.freeze({
    list(table,{limit=100,offset=0}={}){
      const state=access(table,'view');
      if(!Number.isInteger(limit)||limit<1||limit>1000||!Number.isInteger(offset)||offset<0)throw denied('分页参数无效',422);
      const rows=db.prepare(`SELECT * FROM ${identifier(table)} WHERE tenant_id=? ORDER BY rowid LIMIT ? OFFSET ?`).all(state.tenantId,limit,offset);
      log(state,'read-list',table);return rows;
    },
    get(table,id){const state=access(table,'view'),row=db.prepare(`SELECT * FROM ${identifier(table)} WHERE tenant_id=? AND id=?`).get(state.tenantId,id);log(state,'read-detail',table);if(!row)throw denied('记录不存在',404);return row;},
    insert(table,record){return transact(()=>{
      const state=access(table,'create');validateRecord(table,record);quota(db,state.tenant,table,record);
      const keys=Object.keys(record);
      db.prepare(`INSERT INTO ${identifier(table)}(tenant_id,${keys.map(identifier).join(',')}) VALUES(?,${keys.map(()=>'?').join(',')})`).run(state.tenantId,...keys.map(k=>record[k]));
      log(state,'create',table);return record.id;
    });},
    update(table,id,record){return transact(()=>{
      const state=access(table,'edit');validateRecord(table,record);if('id' in record)throw denied('不能修改记录标识');
      const previous=db.prepare(`SELECT * FROM ${identifier(table)} WHERE tenant_id=? AND id=?`).get(state.tenantId,id);if(!previous)throw denied('记录不存在',404);
      quota(db,state.tenant,table,{...previous,...record},previous);const keys=Object.keys(record);if(!keys.length)return;
      db.prepare(`UPDATE ${identifier(table)} SET ${keys.map(k=>identifier(k)+'=?').join(',')} WHERE tenant_id=? AND id=?`).run(...keys.map(k=>record[k]),state.tenantId,id);log(state,'edit',table);
    });},
    deleteMany(table,ids){return transact(()=>{
      const state=access(table,table==='trash'?'purge':'delete');
      // This low-level method is physical deletion. Ordinary business deletion
      // must keep the existing soft-delete/tombstone workflow in the service.
      validateContext(db,context,{write:true,permission:'trash.purge'});
      if(!Array.isArray(ids)||!ids.length||ids.length>500||new Set(ids).size!==ids.length)throw denied('批量选择无效',422);
      for(const id of ids)if(!db.prepare(`SELECT id FROM ${identifier(table)} WHERE tenant_id=? AND id=?`).get(state.tenantId,id))throw denied('记录不存在',404);
      for(const id of ids)db.prepare(`DELETE FROM ${identifier(table)} WHERE tenant_id=? AND id=?`).run(state.tenantId,id);
      log(state,'delete-batch',table);return ids.length;
    });},
    setting(key){
      if(!registeredSetting(key))throw denied('未登记配置键');
      const identity=contextIdentity(db,context),state=validateContext(db,context,{permission:settingMenu(key,{db,tenantId:identity.tenantId})+'.view'});
      const row=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(state.tenantId,key);log(state,'read-setting',key.split(':')[0]);
      return row?JSON.parse(row.value):emptyTenantSetting(key);
    },
    setSetting(key,value){return transact(()=>{
      if(!registeredSetting(key))throw denied('未登记配置键');
      const identity=contextIdentity(db,context),owner=settingMenu(key,{db,tenantId:identity.tenantId,value});
      const previousState=validateContext(db,context,{permission:owner+'.view'});
      const previous=db.prepare('SELECT * FROM settings WHERE tenant_id=? AND key=?').get(previousState.tenantId,key);
      const isPlan=/^(combinationPlan:|simulationPlan:|customMaterialPlan:|sourceAlertRule:)/.test(key);
      const state=validateContext(db,context,{write:true,permission:owner+'.'+(!previous&&isPlan?'create':'edit')});
      const encoded=JSON.stringify(value);if(encoded===undefined)throw denied('配置不是JSON',422);
      quota(db,state.tenant,'settings',{key,value:encoded},previous);
      db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(state.tenantId,key,encoded);
      log(state,'write-setting',key.split(':')[0]);
    });},
  });
}
