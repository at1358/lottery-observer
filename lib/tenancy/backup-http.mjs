import {mkdirSync,chmodSync,rmSync,statSync,statfsSync,readdirSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable,Transform} from 'node:stream';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {validateContext,audit,denied} from './context.mjs';
import {checkBackupPassphrase} from './backup-store.mjs';
import {BACKUP_ROUTES} from './backup-routes.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_BYTES=8*1024**3,TTL=30*60*1000;
// Maps belong to one HTTP controller and contain only owner IDs, private file
// locations and bounded reports. Never passphrases, cookies, or business rows.
export function createBackupHttp(db,accounts,config){
 const root=path.resolve(config.DATA_DIR||'data','private','backup-jobs'),database=path.resolve(config.DATA_DIR||'data','observer.sqlite'),jobs=new Map(),uploads=new Map();let active=0;
 const directory=id=>path.join(root,id);
 function cleanup(){const now=Date.now();for(const [id,value] of [...jobs,...uploads])if(value.finished&&now-value.finished>TTL){rmSync(directory(id),{recursive:true,force:true});jobs.delete(id);uploads.delete(id);}mkdirSync(root,{recursive:true,mode:0o700});chmodSync(root,0o700);
  for(const id of readdirSync(root))if(UUID.test(id)&&!jobs.has(id)&&!uploads.has(id)&&now-statSync(directory(id)).mtimeMs>TTL)rmSync(directory(id),{recursive:true,force:true});
 }
 const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
 function own(map,id,owner){if(!UUID.test(id||''))throw denied('备份任务不存在',404);const entry=map.get(id);if(!entry||entry.owner!==owner)throw denied('备份任务不存在',404);return entry;}
 async function input(request,allowed){if(Number(request.headers.get('content-length')||0)>16384)throw denied('请求过大',413);const reader=request.body?.getReader(),chunks=[];let size=0;try{if(reader)for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>16384)throw denied('请求过大',413);chunks.push(value);}const data=JSON.parse(Buffer.concat(chunks).toString());if(!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).some(key=>!allowed.includes(key)))throw denied('备份参数无效',422);return data;}catch(error){if(error.status)throw error;throw denied('备份参数无效',422);}finally{reader?.releaseLock();}}
 function start(identity,operation,options){if(active>=2||jobs.size+uploads.size>=32)throw denied('已有备份任务正在处理，请稍后再试',429);const id=randomUUID(),dir=directory(id);mkdirSync(dir,{mode:0o700});try{audit(db,identity.user.id,options.tenantId||null,'backup-'+operation+'-started',id);}catch(error){rmSync(dir,{recursive:true,force:true});throw error;}const job={owner:identity.user.id,id,operation,state:'running',created:Date.now(),finished:null,result:null,error:null};jobs.set(id,job);active++;
  const destination=path.join(dir,'backup.obsenc'),restoreDestination=path.resolve(config.DATA_DIR||'data','private','restored',id,'observer.sqlite');
  let settled=false;const finish=(ok,result,code)=>{if(settled)return;settled=true;active--;if(ok&&operation==='import'&&result.requiresOfflineActivation)result.restorePath='private/restored/'+id+'/observer.sqlite';if(!ok){rmSync(dir,{recursive:true,force:true});rmSync(path.dirname(restoreDestination),{recursive:true,force:true});}if(options.file){const uploadId=path.basename(path.dirname(options.file));uploads.delete(uploadId);rmSync(directory(uploadId),{recursive:true,force:true});}
   // Another SQLite writer can temporarily hold the audit database. Never
   // throw from a Worker event (which would terminate the HTTP process), and
   // do not expose completion/download until the completion audit is durable.
   const publish=()=>{try{audit(db,identity.user.id,result?.tenantId||options.tenantId||null,'backup-'+operation+'-'+(ok?'completed':'failed'),id,ok?'success':'failed');job.finished=Date.now();job.state=ok?'completed':'failed';job.result=ok?result:null;job.error=ok?null:code||'INVALID_ARCHIVE';}catch{const timer=setTimeout(publish,1000);timer.unref();}};publish();};
  try{const worker=new Worker(path.resolve(path.dirname(process.argv[1]),'lib/tenancy/backup-worker.mjs'),{workerData:{...options,database,sessionHash:identity.sessionHash,operation,destination,restoreDestination}});worker.once('message',message=>finish(message.ok,message.result,message.code));worker.once('error',()=>finish(false,null,'WORKER_FAILED'));worker.once('exit',()=>finish(false,null,'WORKER_FAILED'));}catch{finish(false,null,'WORKER_FAILED');}finally{options.passphrase=undefined;}return json({id,state:job.state},202);
 }
 return {async handle(request){let identity;const url=new URL(request.url),route=request.method+' '+url.pathname.replace(/^\/api\//,'');try{
  accounts.secure(request);identity=await accounts.identify(request.headers);validateContext(db,identity.context,{platform:true});
  if(!BACKUP_ROUTES.includes(route))throw denied('接口不存在',404);
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(config.TENANCY_PUBLIC_ORIGIN).origin)throw denied('请求来源不匹配');
  // Secrets and tenant context must never travel in a URL/header. Only the
  // opaque job identifier is accepted in a GET query.
  if([...url.searchParams.keys()].some(key=>request.method!=='GET'||key!=='job')||request.headers.has('x-tenant-id'))throw denied('备份参数无效',422);cleanup();
  if(route==='POST platform/backups/upload'){
   if(uploads.size+jobs.size>=32||active>=2)throw denied('任务过多',429);if(!request.body||Number(request.headers.get('content-length')||0)>MAX_BYTES)throw denied('文件过大或为空',413);
   const free=()=>{const s=statfsSync(root);return BigInt(s.bavail)*BigInt(s.bsize);};if(free()<BigInt(Number(request.headers.get('content-length')||0))+67108864n)throw denied('磁盘空间不足',413);
   const id=randomUUID(),dir=directory(id);mkdirSync(dir,{mode:0o700});const upload={owner:identity.user.id,finished:null,file:path.join(dir,'upload')};uploads.set(id,upload);let size=0,checked=0;
   try{await pipeline(Readable.fromWeb(request.body),new Transform({transform(chunk,_encoding,done){size+=chunk.length;let error=size>MAX_BYTES?denied('文件过大',413):null;if(size-checked>=1048576){checked=size;if(free()<67108864n)error=denied('磁盘空间不足',413);}done(error,chunk);}}),createWriteStream(upload.file,{flags:'wx',mode:0o600}));validateContext(db,identity.context,{platform:true});if(!size)throw denied('文件为空',422);upload.finished=Date.now();audit(db,identity.user.id,null,'backup-upload',id);return json({uploadId:id,bytes:size},201);}catch(error){uploads.delete(id);rmSync(dir,{recursive:true,force:true});throw error;}
  }
  if(route==='POST platform/backups/export'){const data=await input(request,['scope','tenantId','passphrase']);checkBackupPassphrase(data.passphrase);if(!['full','tenant'].includes(data.scope)||data.scope==='full'&&data.tenantId||data.scope==='tenant'&&!db.prepare("SELECT 1 FROM tenants WHERE id=? AND status<>'importing'").get(data.tenantId))throw denied('备份范围无效',422);return start(identity,'export',data);}
  if(route==='POST platform/backups/import'){const data=await input(request,['scope','name','uploadId','passphrase']);checkBackupPassphrase(data.passphrase);if(!['full','tenant'].includes(data.scope)||data.scope==='tenant'&&(typeof data.name!=='string'||!data.name.trim()||data.name.length>80))throw denied('导入范围无效',422);const upload=own(uploads,data.uploadId,identity.user.id);if(!upload.finished||upload.consumed)throw denied('上传任务不可用',409);const response=start(identity,'import',{scope:data.scope,name:data.name,passphrase:data.passphrase,file:upload.file});upload.consumed=true;return response;}
  const job=own(jobs,url.searchParams.get('job'),identity.user.id);
  if(route==='GET platform/backups/status')return json({id:job.id,operation:job.operation,state:job.state,error:job.error,result:job.result});
  if(job.operation!=='export'||job.state!=='completed')throw denied('备份尚未完成',409);audit(db,identity.user.id,null,'backup-download',job.id);const file=path.join(directory(job.id),'backup.obsenc'),handle=await open(file,'r'),stream=handle.createReadStream({autoClose:true});return new Response(Readable.toWeb(stream),{headers:{'Content-Type':'application/octet-stream','Content-Length':String(statSync(file).size),'Content-Disposition':'attachment; filename="observer-'+job.id+'.obsenc"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(error){if(identity&&error.status!==401)audit(db,identity.user.id,null,'backup-request-denied',BACKUP_ROUTES.includes(route)?route:'unknown-backup-route','denied');return json({error:error.status===413?'文件或请求过大':error.status===401?'请重新登录':error.status===429?'任务繁忙，请稍后重试':'备份请求未通过校验',code:/^[A-Z_]{2,40}$/.test(error.code||'')?error.code:undefined},error.status||422);}}
 };
}
