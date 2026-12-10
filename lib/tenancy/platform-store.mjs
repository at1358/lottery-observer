import {randomUUID} from 'node:crypto';
import {validateContext,audit,denied} from './context.mjs';

const now=()=>new Date().toISOString();
const allowedQuotas=['max_sources','max_combinations','max_simulations','min_collection_interval'];
const summaryTables=new Set(['sources','predictions','draws','folders','jobs','trash']);
export function platformStore(db,context){
  const actor=()=>validateContext(db,context,{platform:true}).user.id;
  function transaction(body){actor();db.exec('BEGIN IMMEDIATE');try{const result=body();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
  return Object.freeze({
    createTenant(name){return transaction(()=>{
      const id=randomUUID(),user=actor();if(typeof name!=='string'||!name.trim()||name.length>80)throw denied('租户名称无效',422);
      db.prepare('INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,name.trim(),'active',now(),now());
      audit(db,user,id,'create-tenant',id);return id;
    });},
    setTenant(id,{status,quotas={}}){return transaction(()=>{
      const user=actor(),previous=db.prepare('SELECT id,status FROM tenants WHERE id=?').get(id);if(!previous)throw denied('租户不存在',404);
      if(status!==undefined&&!['active','disabled'].includes(status))throw denied('状态无效',422);
      for(const [key,value] of Object.entries(quotas)){
        if(!allowedQuotas.includes(key)||!Number.isSafeInteger(value)||value<(key==='min_collection_interval'?1:0)||value>1000000)throw denied('配额无效',422);
        db.prepare(`UPDATE tenants SET ${key}=? WHERE id=?`).run(value,id);
      }
      if(status!==undefined)db.prepare('UPDATE tenants SET status=? WHERE id=?').run(status,id);
      db.prepare('UPDATE tenants SET state_revision=state_revision+1,updated_at=? WHERE id=?').run(now(),id);
      if(status==='disabled'&&previous.status!=='disabled'){
        db.prepare('DELETE FROM app_sessions WHERE user_id IN (SELECT id FROM app_users WHERE tenant_id=?)').run(id);
        db.prepare('UPDATE admin_write_leases SET revoked_at=? WHERE tenant_id=?').run(now(),id);
      }
      audit(db,user,id,'update-tenant',id);
    });},
    summary(table){
      const user=actor();if(!summaryTables.has(table))throw denied('不支持该汇总');
      let active=['sources','predictions','folders'].includes(table)?' AND d.deleted_batch IS NULL':table==='trash'?' AND d.restored_at IS NULL':'';
      if(table==='predictions')active+=' AND EXISTS(SELECT 1 FROM sources s WHERE s.tenant_id=d.tenant_id AND s.id=d.source_id AND s.deleted_batch IS NULL)';
      const rows=db.prepare(`SELECT t.id AS tenant_id,t.name AS tenant_name,COUNT(d.tenant_id) AS count FROM tenants t LEFT JOIN ${table} d ON d.tenant_id=t.id${active} GROUP BY t.id ORDER BY t.id`).all();
      audit(db,user,null,'all-tenants-summary',table);return {rows,total:rows.reduce((sum,r)=>sum+r.count,0)};
    },
    auditRetention(days){return transaction(()=>{
      const user=actor();if(!Number.isSafeInteger(days)||days<1||days>36500)throw denied('保留天数须为1–36500',422);
      db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('auditRetentionDays',JSON.stringify(days));
      audit(db,user,null,'audit-retention',String(days));
    });},
    pruneAudit(){return transaction(()=>{
      const user=actor(),days=JSON.parse(db.prepare('SELECT value FROM platform_state WHERE key=?').get('auditRetentionDays')?.value||'180');
      if(!Number.isSafeInteger(days)||days<1)throw denied('审计保留配置无效');
      const result=db.prepare('DELETE FROM platform_audit_logs WHERE created_at<?').run(new Date(Date.now()-days*86400000).toISOString());
      audit(db,user,null,'prune-audit',String(result.changes));return Number(result.changes);
    });},
  });
}
