import {createHash} from 'node:crypto';
import {PRIVATE_TABLES} from './tables.mjs';
const quote=value=>'"'+value.replaceAll('"','""')+'"';
export const HASH_BATCH_BYTES=512*1024,HASH_BATCH_ROWS=128,HASH_CHUNK_BYTES=64*1024;
function frame(hash,value){
  const data=ArrayBuffer.isView(value)?Buffer.from(value.buffer,value.byteOffset,value.byteLength):Buffer.from(String(value)),length=Buffer.alloc(8);length.writeBigUInt64BE(BigInt(data.length));hash.update(length);hash.update(data);
}
function scalar(hash,type,value){
  frame(hash,type);
  if(type==='real'){const binary=Buffer.alloc(8);binary.writeDoubleBE(value);frame(hash,binary);}
  else frame(hash,value===null?'':value);
}
// Keyset pages cap both row count and aggregate payload. Oversized values are
// read as BLOB chunks, preserving bytes even when TEXT contains invalid UTF-8.
export function hashTable(db,table,{tenantId,columns,excludeKeys=[]}={}){
  if(![...PRIVATE_TABLES,'app_users'].includes(table))throw Error('不支持哈希此表');
  if(excludeKeys.length&&(table!=='settings'||excludeKeys.length>32))throw Error('哈希排除项仅用于单独核对的少量固化配置');
  columns||=db.prepare(`PRAGMA table_info(${quote(table)})`).all().filter(c=>c.name!=='tenant_id').map(c=>c.name);
  const hash=createHash('sha256');let scope=tenantId===undefined?'': 'tenant_id=? AND ';const args=tenantId===undefined?[]:[tenantId];
  if(excludeKeys.length){scope+='key NOT IN ('+excludeKeys.map(()=>'?').join(',')+') AND ';args.push(...excludeKeys);}
  frame(hash,table);columns.forEach(c=>frame(hash,c));
  const size=columns.map(c=>`coalesce(length(CAST(${quote(c)} AS BLOB)),0)`).join('+');
  const metadata=db.prepare(`SELECT rowid AS _rowid,${size} AS _bytes FROM ${quote(table)} WHERE ${scope}rowid>? ORDER BY rowid LIMIT ?`);metadata.setReadBigInts(true);
  const firstMetadata=db.prepare(`SELECT rowid AS _rowid,${size} AS _bytes FROM ${quote(table)} WHERE ${scope}rowid>=? ORDER BY rowid LIMIT ?`);firstMetadata.setReadBigInts(true);
  const projection=columns.map((c,i)=>`typeof(${quote(c)}) AS _type${i},CASE WHEN typeof(${quote(c)}) IN ('text','blob') THEN CAST(${quote(c)} AS BLOB) ELSE ${quote(c)} END AS _value${i}`).join(',');
  let cursor=-9223372036854775808n,count=0,batches=0,maxBatchBytes=0;
  for(;;){
    const page=(count===0?firstMetadata:metadata).all(...args,cursor,HASH_BATCH_ROWS);if(!page.length)break;
    let offset=0;
    while(offset<page.length){
      const selected=[];let bytes=0;
      while(offset<page.length&&Number(page[offset]._bytes)<=HASH_BATCH_BYTES&&bytes+Number(page[offset]._bytes)<=HASH_BATCH_BYTES){bytes+=Number(page[offset]._bytes);selected.push(page[offset++]._rowid);}
      if(selected.length){
        const statement=db.prepare(`SELECT rowid AS _rowid,${projection} FROM ${quote(table)} WHERE ${scope}rowid IN (${selected.map(()=>'?').join(',')}) ORDER BY rowid`);statement.setReadBigInts(true);
        for(const row of statement.all(...args,...selected)){frame(hash,row._rowid);for(let i=0;i<columns.length;i++)scalar(hash,row['_type'+i],row['_value'+i]);count++;}
        maxBatchBytes=Math.max(maxBatchBytes,bytes);batches++;
      }else{
        const rowId=page[offset++]._rowid;frame(hash,rowId);
        for(const column of columns){
          const info=db.prepare(`SELECT typeof(${quote(column)}) AS type,length(CAST(${quote(column)} AS BLOB)) AS size FROM ${quote(table)} WHERE ${scope}rowid=?`).get(...args,rowId);
          if(info.type==='real'){const row=db.prepare(`SELECT ${quote(column)} AS value FROM ${quote(table)} WHERE ${scope}rowid=?`).get(...args,rowId);scalar(hash,info.type,row.value);continue;}
          frame(hash,info.type);const length=Buffer.alloc(8);length.writeBigUInt64BE(BigInt(info.size||0));hash.update(length);
          const statement=db.prepare(`SELECT substr(CAST(${quote(column)} AS BLOB),?,?) AS chunk FROM ${quote(table)} WHERE ${scope}rowid=?`);
          for(let start=1;start<=(info.size||0);start+=HASH_CHUNK_BYTES)hash.update(statement.get(start,HASH_CHUNK_BYTES,...args,rowId).chunk);
        }
        maxBatchBytes=Math.max(maxBatchBytes,HASH_CHUNK_BYTES);batches++;count++;
      }
    }
    cursor=page.at(-1)._rowid;
  }
  return {count,sha256:hash.digest('hex'),columns,batches,maxBatchBytes};
}
export function hashInventory(db,tenantId){return Object.fromEntries(PRIVATE_TABLES.map(table=>[table,hashTable(db,table,{tenantId})]));}
