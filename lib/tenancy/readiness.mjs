export const READINESS_KEY='tenancyReleaseReadiness';
export function tenancyReady(db){
 let value;try{value=JSON.parse(db.prepare('SELECT value FROM platform_state WHERE key=?').get(READINESS_KEY)?.value||'null');}catch{return false;}
 return value?.version===1&&[1,2,3,4,5,6].every(stage=>value.stages?.[stage]==='accepted');
}
import path from 'node:path';
import {existsSync} from 'node:fs';
import {openTenantDatabase} from './database.mjs';
// Production standalone entry gate: covers HTML/static routes as well as API.
// Read-only connection; never sets the marker or creates a database file.
export function createReadinessGuard(config=process.env){
 const file=path.resolve(config.DATA_DIR||'data','observer.sqlite');let connection;
 return (_request,response)=>{
  try{
   if(!existsSync(file))return false;
   connection??=openTenantDatabase(file,{readOnly:true});
   if(!connection.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tenants'").get())return false;
   if(config.TENANCY_BACKEND_ENABLED==='1'&&tenancyReady(connection))return false;
  }catch{}
  response.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});response.end(JSON.stringify({error:'租户数据库尚未开放：所有阶段验收完成后才可启用'}));return true;
 };
}
