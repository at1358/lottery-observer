import {createReadStream} from 'node:fs';
import {backupFailure} from './backup-schema.mjs';
// Restricted v1 envelope reader: one row at a time, never JSON.parse(the file).
// Arbitrary original text remains a JSON string; row size is capped at 64 MiB.
export async function readLegacyBackup(file,onRow,validateRowJson){
 const input=createReadStream(file,{highWaterMark:65536})[Symbol.asyncIterator](),decoder=new TextDecoder('utf-8',{fatal:true});let buffer='',index=0,ended=false;
 async function available(){while(index>=buffer.length&&!ended){const next=await input.next();buffer=next.done?decoder.decode():decoder.decode(next.value,{stream:true});index=0;ended=!!next.done;}return index<buffer.length;}
 async function peek(){return await available()?buffer[index]:null;}
 async function skip(){while(await available()&&/[\s\ufeff]/.test(buffer[index]))index++;}
 async function expect(char){await skip();if(await peek()!==char)throw backupFailure('LEGACY_JSON');index++;}
 async function value(limit=64*1024*1024){await skip();const parts=[];let bytes=0,quoted=false,escaped=false,depth=0,started=false,stringOnly=false;
  while(await available()){
   const start=index;let finished=false;
   while(index<buffer.length){const c=buffer[index];
    if(!started){started=true;if(c==='"'){quoted=true;stringOnly=true;}else if(c==='{'||c==='[')depth=1;else if(c===null)throw backupFailure('LEGACY_JSON');index++;continue;}
    if(quoted){index++;if(escaped){escaped=false;continue;}if(c==='\\'){escaped=true;continue;}if(c==='"'){quoted=false;if(stringOnly&&depth===0){finished=true;break;}}continue;}
    if(depth){if(c==='"')quoted=true;else if(c==='{'||c==='[')depth++;else if(c==='}'||c===']'){depth--;if(!depth){index++;finished=true;break;}}if(depth>128)throw backupFailure('JSON_DEPTH');index++;}
    else if(/[,}\]\s]/.test(c)){finished=true;break;}else index++;
   }
   const text=buffer.slice(start,index);bytes+=Buffer.byteLength(text);if(bytes>limit)throw backupFailure('LEGACY_ROW_TOO_LARGE');parts.push(text);if(finished)break;
  }
  const raw=parts.join('');if(!raw||quoted||depth)throw backupFailure('LEGACY_JSON');try{return {raw,value:JSON.parse(raw)};}catch{throw backupFailure('LEGACY_JSON');}
 }
 async function object(callback){await expect('{');const keys=new Set();await skip();if(await peek()==='}'){index++;return;}for(;;){const key=(await value(1024)).value;if(typeof key!=='string'||keys.has(key))throw backupFailure('LEGACY_FIELDS');keys.add(key);await expect(':');await callback(key);await skip();const c=await peek();if(c==='}'){index++;break;}await expect(',');}}
 let format=false,tables=false;const counts=Object.create(null);
 try{await object(async key=>{
  if(key==='format'){format=(await value(1024)).value==='period-observer-backup-v1';}
  else if(key==='createdAt'){const v=(await value(4096)).value;if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))throw backupFailure('LEGACY_FIELDS');}
  else if(key==='tables'){tables=true;await object(async table=>{counts[table]=0;await expect('[');await skip();if(await peek()===']'){index++;return;}for(;;){const row=await value();if(!row.value||typeof row.value!=='object'||Array.isArray(row.value))throw backupFailure('LEGACY_FIELDS');validateRowJson(row.raw);await onRow(table,row.value);counts[table]++;await skip();if(await peek()===']'){index++;break;}await expect(',');}});}
  else throw backupFailure('LEGACY_FIELDS');
 });await skip();if(await peek()!==null||!format||!tables)throw backupFailure('LEGACY_FORMAT');return counts;
 }finally{await input.return?.();}
}
