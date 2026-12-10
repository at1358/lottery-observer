import {randomUUID} from 'node:crypto';
import {validateContext,audit,denied} from './context.mjs';
import {evaluate,statistics} from '../domain.mjs';
import {effectivePrediction} from '../complete-prediction.mjs';
import {rulesWithReference} from '../number-reference.mjs';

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
      const user=actor(),previous=db.prepare("SELECT id,status FROM tenants WHERE id=? AND status<>'importing'").get(id);if(!previous)throw denied('租户不存在',404);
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
      const rows=db.prepare(`SELECT t.id AS tenant_id,t.name AS tenant_name,COUNT(d.tenant_id) AS count FROM tenants t LEFT JOIN ${table} d ON d.tenant_id=t.id${active} WHERE t.status<>'importing' GROUP BY t.id ORDER BY t.id`).all();
      audit(db,user,null,'all-tenants-summary',table);return {rows,total:rows.reduce((sum,r)=>sum+r.count,0)};
    },
    records({kind='sources',tenantId,page=1,pageSize=25}={}){
      const user=actor(),tenants=db.prepare("SELECT id,name FROM tenants WHERE status<>'importing' ORDER BY created_at,id").all();
      if(tenantId&&!tenants.some(t=>t.id===tenantId))throw denied('租户不存在',404);
      const selected=tenantId?tenants.filter(t=>t.id===tenantId):tenants;
      page=Number(page);pageSize=Number(pageSize);if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||!Number.isSafeInteger((page-1)*pageSize))throw denied('分页无效',422);
      const views={
        sources:{columns:['id','name','kind','year','enabled','last_run','next_run'],sql:'SELECT id,name,kind,year,enabled,last_run,next_run FROM sources WHERE tenant_id=? AND deleted_batch IS NULL ORDER BY created_at,id',count:'SELECT COUNT(*) n FROM sources WHERE tenant_id=? AND deleted_batch IS NULL'},
        materials:{columns:['id','name','year','issue','kind','raw','first_seen'],sql:'SELECT p.id,s.name,p.year,p.issue,p.kind,p.raw,p.first_seen FROM predictions p JOIN sources s ON s.tenant_id=? AND s.id=p.source_id WHERE p.tenant_id=? AND p.deleted_batch IS NULL AND s.deleted_batch IS NULL ORDER BY p.year DESC,p.issue DESC,p.id',count:'SELECT COUNT(*) n FROM predictions p JOIN sources s ON s.tenant_id=? AND s.id=p.source_id WHERE p.tenant_id=? AND p.deleted_batch IS NULL AND s.deleted_batch IS NULL'},
        draws:{columns:['id','year','issue','number','zodiac','numbers','zodiacs','draw_date'],sql:'SELECT id,year,issue,number,zodiac,numbers,zodiacs,draw_date FROM draws WHERE tenant_id=? ORDER BY year DESC,issue DESC,id',count:'SELECT COUNT(*) n FROM draws WHERE tenant_id=?'},
      };
      let rows=[],total=0,columns;
      if(Object.hasOwn(views,kind)){
        const view=views[kind];columns=view.columns;let skip=(page-1)*pageSize;
        for(const t of selected){const args=kind==='materials'?[t.id,t.id]:[t.id],count=db.prepare(view.count).get(...args).n;total+=count;if(skip>=count){skip-=count;continue;}if(rows.length<pageSize){const values=db.prepare(view.sql+' LIMIT ? OFFSET ?').all(...args,pageSize-rows.length,skip);rows.push(...values.map(row=>({tenant_id:t.id,tenant_name:t.name,...row})));}skip=0;}
      }else if(kind==='statistics'){
        columns=['sources','materials','draws','folders'];total=selected.length;
        rows=selected.slice((page-1)*pageSize,page*pageSize).map(t=>({tenant_id:t.id,tenant_name:t.name,
          sources:this.summaryCount('sources',t.id),materials:this.summaryCount('predictions',t.id),draws:this.summaryCount('draws',t.id),folders:this.summaryCount('folders',t.id)}));
      }else if(kind==='ranking'){
        columns=['name','total','win','loss','settled','rate','errorRate','latestWin','latestLoss','collectionFailed','pending','review'];let skip=(page-1)*pageSize;
        for(const t of selected){const count=this.summaryCount('sources',t.id);total+=count;if(skip>=count){skip-=count;continue;}if(rows.length<pageSize){
          const sources=db.prepare('SELECT id,name FROM sources WHERE tenant_id=? AND deleted_batch IS NULL ORDER BY created_at,id LIMIT ? OFFSET ?').all(t.id,pageSize-rows.length,skip),ids=sources.map(s=>s.id),marks=ids.map(()=>'?').join(',');
          if(ids.length){const predictions=db.prepare('SELECT * FROM predictions WHERE tenant_id=? AND deleted_batch IS NULL AND source_id IN ('+marks+')').all(t.id,...ids),periods=db.prepare("SELECT * FROM collection_periods WHERE tenant_id=? AND deleted_batch IS NULL AND status='failed' AND source_id IN ("+marks+')').all(t.id,...ids),draws=new Map(db.prepare('SELECT * FROM draws WHERE tenant_id=?').all(t.id).map(d=>[d.year+'-'+d.issue,d])),config=new Map(db.prepare("SELECT key,value FROM settings WHERE tenant_id=? AND (key='rules' OR key LIKE 'numberReference:%')").all(t.id).map(r=>[r.key,JSON.parse(r.value)])),failures=new Map(periods.map(r=>[r.source_id+'-'+r.year+'-'+r.issue,r])),existing=new Set(predictions.map(r=>r.source_id+'-'+r.year+'-'+r.issue));
            const values=predictions.map(initial=>{const p=effectivePrediction(initial),draw=draws.get(p.year+'-'+p.issue),failure=failures.get(p.source_id+'-'+p.year+'-'+p.issue),rules=rulesWithReference(config.get('rules')?.years?.[p.year]||{},config.get('numberReference:'+p.year));return {...p,verdict:failure?{status:'collection_failed'}:evaluate(p,draw,rules)};});
            for(const failure of periods)if(!existing.has(failure.source_id+'-'+failure.year+'-'+failure.issue))values.push({...failure,verdict:{status:'collection_failed'}});
            for(const source of sources){const stats=statistics(values.filter(p=>p.source_id===source.id)),issue=v=>v?v.year+'-'+v.issue:null;rows.push({tenant_id:t.id,tenant_name:t.name,name:source.name,...stats,latestWin:issue(stats.latestWin),latestLoss:issue(stats.latestLoss)});}
          }
        }skip=0;}
      }else if(kind==='ledgers'){
        columns=['name','ledger_type','settled','profitCents','balanceCents','lastCheckedAt'];
        // Only reviewed summary fields, never the settings JSON or credentials.
        let skip=(page-1)*pageSize;
        for(const t of selected){const packs=db.prepare("SELECT key,json_extract(value,'$.stats') AS stats,json_extract(value,'$.lastCheckedAt') AS checked FROM settings WHERE tenant_id=? AND (key='costLedgerResult' OR key LIKE 'simulationRows:%') ORDER BY key").all(t.id),names=new Map(db.prepare("SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.name') AS name FROM settings WHERE tenant_id=? AND key LIKE 'simulationPlan:%' AND json_extract(value,'$.deletedAt') IS NULL").all(t.id).map(p=>[p.id,p.name]));
          const items=packs.filter(p=>p.key==='costLedgerResult'||names.has(p.key.slice('simulationRows:'.length)));total+=items.length;
          for(const pack of items){if(skip){skip--;continue;}if(rows.length>=pageSize)continue;const s=JSON.parse(pack.stats||'{}');rows.push({tenant_id:t.id,tenant_name:t.name,name:pack.key==='costLedgerResult'?'成本账本':names.get(pack.key.slice('simulationRows:'.length)),ledger_type:pack.key==='costLedgerResult'?'cost':'simulation',settled:s.settled??0,profitCents:s.profitCents??null,balanceCents:s.balanceCents??null,lastCheckedAt:pack.checked??null});}
        }
      }else throw denied('汇总类型不存在',422);
      audit(db,user,tenantId||null,'all-tenants-records',kind);return {kind,columns:['tenant_id','tenant_name',...columns],rows,total,page,pageSize};
    },
    summaryCount(table,tenantId){actor();if(!summaryTables.has(table))throw denied();let filter=['sources','predictions','folders'].includes(table)?' AND deleted_batch IS NULL':'';if(table==='predictions')filter+=' AND EXISTS(SELECT 1 FROM sources s WHERE s.tenant_id=? AND s.id=predictions.source_id AND s.deleted_batch IS NULL)';return db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE tenant_id=?'+filter).get(...table==='predictions'?[tenantId,tenantId]:[tenantId]).n;},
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
