import {createHash} from 'node:crypto';
import {quoteBackup,backupFailure} from './backup-schema.mjs';
// Portable, type-framed hashes sorted by logical primary keys. Physical rowid
// is deliberately omitted; a new tenant cannot reuse another tenant's rowids.
export function backupTableHash(db,table,schema,{tenantId,omitTenant=false}={}){
 const info=schema[table];if(!info)throw backupFailure('TABLES');const columns=info.filter(c=>!omitTenant||c.name!=='tenant_id').map(c=>c.name),keys=info.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name),order=keys.map(quoteBackup).join(','),hash=createHash('sha256');
 const frame=v=>{const data=ArrayBuffer.isView(v)?Buffer.from(v.buffer,v.byteOffset,v.byteLength):Buffer.from(String(v)),size=Buffer.alloc(8);size.writeBigUInt64BE(BigInt(data.length));hash.update(size);hash.update(data);};
 frame(table);columns.forEach(frame);const scope=tenantId===undefined?'':'tenant_id=? AND ',args=tenantId===undefined?[]:[tenantId],size=columns.map(c=>'coalesce(length(CAST('+quoteBackup(c)+' AS BLOB)),0)').join('+'),meta=db.prepare('SELECT rowid AS _rowid,'+keys.map(quoteBackup).join(',')+','+size+' AS _bytes FROM '+quoteBackup(table)+' WHERE '+scope+'1=1 ORDER BY '+order);meta.setReadBigInts(true);
 const projection=columns.map((c,i)=>'typeof('+quoteBackup(c)+') AS t'+i+',CASE WHEN typeof('+quoteBackup(c)+") IN ('text','blob') THEN CAST("+quoteBackup(c)+' AS BLOB) ELSE '+quoteBackup(c)+' END AS v'+i).join(',');let count=0,maxBatchBytes=0,pending=[],bytes=0;
 const scalar=(type,value)=>{frame(type);if(type==='real'){const data=Buffer.alloc(8);data.writeDoubleBE(value);frame(data);}else frame(value===null?'':value);};
 const flush=()=>{if(!pending.length)return;const q=db.prepare('SELECT '+projection+' FROM '+quoteBackup(table)+' WHERE rowid IN ('+pending.map(()=>'?').join(',')+') ORDER BY '+order);q.setReadBigInts(true);for(const r of q.all(...pending)){columns.forEach((_,i)=>scalar(r['t'+i],r['v'+i]));count++;}maxBatchBytes=Math.max(maxBatchBytes,bytes);pending=[];bytes=0;};
 for(const row of meta.iterate(...args)){
  const size=Number(row._bytes);if(size>512*1024){flush();for(const column of columns){const q=db.prepare('SELECT typeof('+quoteBackup(column)+') AS type,length(CAST('+quoteBackup(column)+' AS BLOB)) AS size FROM '+quoteBackup(table)+' WHERE rowid=?'),cell=q.get(row._rowid);if(!['text','blob'].includes(cell.type)){const value=db.prepare('SELECT '+quoteBackup(column)+' AS v FROM '+quoteBackup(table)+' WHERE rowid=?');value.setReadBigInts(true);scalar(cell.type,value.get(row._rowid).v);continue;}frame(cell.type);const n=Buffer.alloc(8);n.writeBigUInt64BE(BigInt(cell.size));hash.update(n);for(let start=1;start<=cell.size;start+=65536)hash.update(db.prepare('SELECT substr(CAST('+quoteBackup(column)+' AS BLOB),?,65536) AS chunk FROM '+quoteBackup(table)+' WHERE rowid=?').get(start,row._rowid).chunk);}count++;maxBatchBytes=Math.max(maxBatchBytes,65536);
  }else{if(bytes+size>512*1024||pending.length>=128)flush();pending.push(row._rowid);bytes+=size;}
 }flush();return {count,sha256:hash.digest('hex'),columns:info.map(c=>c.name),maxBatchBytes};
}
