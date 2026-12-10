import {audit} from './context.mjs';
// Trusted all-tenant tick only. Tenant capabilities never enter this module.
export function maintainPlatform(db,at=Date.now()){
 db.exec('BEGIN IMMEDIATE');try{
  const get=key=>db.prepare('SELECT value FROM platform_state WHERE key=?').get(key)?.value;
  const day=new Date(at).toISOString().slice(0,10),previous=JSON.parse(get('auditRetentionLastRun')||'null');if(previous===day){db.exec('COMMIT');return {skipped:true};}
  const days=JSON.parse(get('auditRetentionDays')||'180');if(!Number.isSafeInteger(days)||days<1||days>36500)throw Error('审计保留配置无效');
  const result=db.prepare('DELETE FROM platform_audit_logs WHERE created_at<?').run(new Date(at-days*86400000).toISOString());
  db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('auditRetentionLastRun',JSON.stringify(day));audit(db,null,null,'scheduled-audit-prune',String(result.changes));db.exec('COMMIT');return {deleted:result.changes};
 }catch(error){db.exec('ROLLBACK');throw error;}
}
