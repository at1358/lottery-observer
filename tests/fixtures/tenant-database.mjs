import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {hashPassword} from '../../lib/password.mjs';
import {migrateLinuxTenancy} from '../../lib/tenancy/migration.mjs';
import {openTenantDatabase} from '../../lib/tenancy/database.mjs';
export async function legacyFixture({parentDirectory=tmpdir()}={}){
  const directory=mkdtempSync(path.join(parentDirectory,'observer-tenancy-test-')),file=path.join(directory,'observer.sqlite');
  const db=new DatabaseSync(file),time='2026-12-09T10:00:00.000Z';
  db.exec('CREATE TABLE _schema_migrations(name TEXT PRIMARY KEY,applied_at TEXT NOT NULL)');
  for(const name of readdirSync(new URL('../../drizzle/',import.meta.url)).filter(n=>/^\d+.*\.sql$/.test(n)).sort()){
    db.exec(readFileSync(new URL('../../drizzle/'+name,import.meta.url),'utf8'));db.prepare('INSERT INTO _schema_migrations VALUES(?,?)').run(name,time);
  }
  const password=randomBytes(20).toString('hex')+'aA1!',hash=await hashPassword(password);
  for(const [id,role] of [['admin','admin'],['a','admin'],['operator','operator'],['viewer','viewer']])db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at) VALUES(?,?,?,?,?,1,?)').run(id,id==='a'?'tenantadmin':id,id,hash,role,time);
  db.prepare('INSERT INTO app_sessions VALUES(?,?,?,?)').run('0'.repeat(64),'admin','2099-01-01T00:00:00.000Z',time);
  db.prepare('INSERT INTO app_sessions VALUES(?,?,?,?)').run('1'.repeat(64),'a','2027-03-09T00:00:00.000Z',time);
  db.prepare('INSERT INTO folders(id,name,created_at) VALUES(?,?,?)').run('kind:36码','36码',time);
  db.prepare('INSERT INTO sources(id,name,kind,year,url,folder_id,created_at) VALUES(?,?,?,?,?,?,?)').run('source-a','原作者【36码】','numbers',2026,'https://example.com','kind:36码',time);
  db.prepare('INSERT INTO predictions(id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen,first_complete_raw,first_complete_seen_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('p-a','source-a',2026,'001','numbers','001期：原文\n【01.02】','{"numbers":[1,2]}',time,time,'001期：原文\n【01.02】',time);
  db.prepare('UPDATE predictions SET historical=1,changed=1,latest_raw=?,latest_parsed=?,latest_kind=?,latest_version=1,retroactive=1,first_verdict=?,first_complete_parsed=?,first_complete_kind=?').run('后改原文\n【03.04】','{"values":[3,4],"valid":true}','号码','{"status":"loss"}','{"values":[1,2],"valid":true}','号码');
  db.prepare('INSERT INTO predictions(id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen,deleted_batch) VALUES(?,?,?,?,?,?,?,?,?,?)').run('p-deleted','source-a',2026,'002','numbers','墓碑原文','{}',time,time,'trash-a');
  db.prepare('INSERT INTO draws(id,year,issue,number,provenance,updated_at) VALUES(?,?,?,?,?,?)').run('draw-a',2026,'001',1,'manual',time);
  db.prepare('INSERT INTO jobs(id,source_id,name,status,message,created_at) VALUES(?,?,?,?,?,?)').run('job-a','source-a','采集','success','原始消息',time);
  db.prepare('INSERT INTO revisions(id,prediction_id,raw,created_at) VALUES(?,?,?,?)').run('revision-a','p-a','原文 证据',time);
  db.prepare('INSERT INTO revisions(id,prediction_id,raw,created_at,change_type,version,metadata) VALUES(?,?,?,?,?,?,?)').run('revision-versioned','p-a','后改原文\n【03.04】',time,'prediction',1,'{"afterDraw":true,"originalVerdict":{"status":"loss"}}');
  db.prepare('INSERT INTO snapshots(id,source_id,html,created_at) VALUES(?,?,?,?)').run('snapshot-a','source-a','<p>原文</p>',time);
  db.prepare('INSERT INTO collection_periods(id,source_id,year,issue,deadline_at,status,reason,finalized_at) VALUES(?,?,?,?,?,?,?,?)').run('period-a','source-a',2026,'001',time,'collected','原始原因',time);
  db.prepare('INSERT INTO trash VALUES(?,?,?,?,?,?,?)').run('trash-a','source','原始回收项',1,'{"ids":["source-a"]}',time,null);
  for(const [key,value] of [['drawSchedule',{enabled:true,dailyTime:'21:38'}],['collectionSchedule',{enabled:true,interval:60}],['customMaterialPlan:1',{id:'1',name:'n−1'}],['numberReference:2026',{year:2026}],['combinationPlan:c1',{id:'c1'}],['simulationPlan:s1',{id:'s1'}]])db.prepare('INSERT INTO settings VALUES(?,?)').run(key,JSON.stringify(value));
  return {directory,file,db,password,hash,close(){try{db.close();}catch{}rmSync(directory,{recursive:true,force:true});}};
}
export async function tenantFixture(){
  const fixture=await legacyFixture();fixture.db.close();
  fixture.migration=await migrateLinuxTenancy({databasePath:fixture.file,backupDirectory:path.join(fixture.directory,'backups'),promoteUser:'admin',backupPassphrase:fixture.password,dryRun:false});
  fixture.db=openTenantDatabase(fixture.file);
  fixture.close=()=>{fixture.db.close();rmSync(fixture.directory,{recursive:true,force:true});};
  fixture.session=(userId,mode='tenant_read',tenant=null)=>{
    const token=randomBytes(32).toString('hex');fixture.db.prepare('INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at,auth_revision,view_mode,active_tenant_id) VALUES(?,?,?,?,1,?,?)').run(token,userId,'2099-01-01T00:00:00.000Z',new Date().toISOString(),mode,tenant);return token;
  };
  return fixture;
}
// Only synthetic local test databases may simulate a future accepted release.
// Neither migration nor application APIs set this production readiness marker.
export function acceptAllStagesForIsolatedTest(db){db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('tenancyReleaseReadiness',JSON.stringify({version:1,stages:Object.fromEntries([1,2,3,4,5,6].map(n=>[n,'accepted']))}));}
