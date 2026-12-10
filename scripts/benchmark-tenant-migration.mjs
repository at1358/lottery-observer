// Explicit local synthetic benchmark. Never opens a supplied production DB.
import {mkdirSync,statSync,statfsSync} from 'node:fs';
import path from 'node:path';
import {legacyFixture} from '../tests/fixtures/tenant-database.mjs';
import {migrateLinuxTenancy} from '../lib/tenancy/migration.mjs';
const args=process.argv.slice(2),size=Number(args[0]||128),root=path.resolve(args[1]||'outputs');
if(!Number.isSafeInteger(size)||size<1||size>4096)throw Error('Synthetic size must be 1–4096 MiB');
mkdirSync(root,{recursive:true});const free=statfsSync(root);if(Number(free.bavail)*Number(free.bsize)<size*1024*1024*8)throw Error('Benchmark needs eight times the requested size in free space');
const f=await legacyFixture({parentDirectory:root}),relative=path.relative(root,f.directory);
if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('Temporary benchmark path escaped requested directory');
try{
  f.db.exec('PRAGMA cache_size=-8192; PRAGMA mmap_size=0; BEGIN IMMEDIATE');
  const insert=f.db.prepare('INSERT INTO snapshots(id,source_id,html,created_at) VALUES(?,?,zeroblob(?),?)');
  for(let i=0;i<size;i++)insert.run('synthetic-'+i,'source-a',1024*1024,'2026-12-10');
  f.db.exec('COMMIT');f.db.close();const bytes=statSync(f.file).size,start=Date.now();
  console.log(JSON.stringify({event:'prepared',syntheticOnly:true,databaseBytes:bytes}));
  const result=await migrateLinuxTenancy({databasePath:f.file,backupDirectory:f.directory,promoteUser:'admin',backupPassphrase:f.password,dryRun:true});
  console.log(JSON.stringify({event:'complete',runtime:process.version,platform:process.platform,databaseBytes:bytes,durationSeconds:(Date.now()-start)/1000,peakRssMiB:process.resourceUsage().maxRSS/1024,snapshotRows:result.counts.snapshots,largestHashBatchBytes:Math.max(...Object.values(result.hashVerification).map(t=>t.maxBatchBytes)),backupBytes:statSync(result.backupPath).size}));
}finally{f.close();}
