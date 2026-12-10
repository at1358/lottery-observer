// Synthetic local database only. No SSH, live collection or external POST.
import {mkdtempSync,rmSync,statSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createBackupDatabase} from '../lib/tenancy/backup-schema.mjs';
import {hashPassword} from '../lib/password.mjs';
import {exportBackup,importBackup} from '../lib/tenancy/backup-store.mjs';
import {ROLE_TEMPLATES} from '../lib/tenancy/permissions.mjs';
const directory=mkdtempSync(path.resolve('outputs/backup-benchmark-')),database=path.join(directory,'observer.sqlite'),passphrase=randomBytes(24).toString('hex');let db;
try{db=createBackupDatabase(database);for(const t of ROLE_TEMPLATES)db.prepare('INSERT INTO role_templates(id,name,permissions_json,created_at) VALUES(?,?,?,?)').run('builtin:'+t.role,t.role,JSON.stringify(t.permissions),'now');db.prepare("INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind) VALUES('synthetic','synthetic','Synthetic',?,'admin',1,'now','platform_admin')").run(await hashPassword(passphrase));
 db.exec("INSERT INTO sources(tenant_id,id,name,kind,year,created_at) VALUES('default','source','Synthetic','numbers',2026,'now'); BEGIN");const insert=db.prepare("INSERT INTO snapshots(tenant_id,id,source_id,html,created_at) VALUES('default',?,'source',?,'now')"),chunk='<p>'+'.'.repeat(512*1024-7)+'</p>';for(let i=0;i<2048;i++)insert.run('snapshot-'+String(i).padStart(5,'0'),chunk);const jobs=db.prepare("INSERT INTO jobs(tenant_id,id,name,status,message,created_at) VALUES('default',?,'Synthetic','success','Synthetic','now')");for(let i=0;i<66000;i++)jobs.run('j-'+i);const p=db.prepare("INSERT INTO predictions(tenant_id,id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen) VALUES('default',?,'source',2020,?,'numbers','Synthetic','{}','now','now')");for(let i=0;i<2200;i++)p.run('p-'+i,String(i));const s=db.prepare("INSERT INTO settings VALUES('default',?,'{}')");for(let i=0;i<268;i++)s.run('sourceReferenceArchive:synthetic-'+i);db.exec('COMMIT');db.close();db=null;
 const before=process.resourceUsage().maxRSS,t0=performance.now(),archive=path.join(directory,'full.obsenc'),exp=await exportBackup({database,destination:archive,scope:'full',passphrase}),t1=performance.now(),rssExport=process.resourceUsage().maxRSS;
 const imp=await importBackup({file:archive,scope:'full',passphrase,restoreDestination:path.join(directory,'restored.sqlite'),lookup:async()=>[{address:'93.184.216.34',family:4}]}),t2=performance.now();
 const report={synthetic:true,runtime:process.version,platform:process.platform,databaseBytes:statSync(database).size,archiveBytes:statSync(archive).size,rows:Object.fromEntries(Object.entries(exp.tables).map(([t,v])=>[t,v.count])),exportMs:Math.round(t1-t0),importMs:Math.round(t2-t1),maxRssKiB:{before,afterExport:rssExport,afterImport:process.resourceUsage().maxRSS},hashesVerified:Object.keys(imp.verifiedTables).length};writeFileSync('outputs/stage5-backup-benchmark.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{db?.close();rmSync(directory,{recursive:true,force:true});}
