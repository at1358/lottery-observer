import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {hostname} from 'node:os';
import {realpathSync,readFileSync,statfsSync} from 'node:fs';
import path from 'node:path';
import {openTenantDatabase} from '../lib/tenancy/database.mjs';
import {authenticateOffline,forgetOffline,enableReadiness} from '../lib/tenancy/offline-admin.mjs';
import {activationPreview,activationDetails,restoreAutomation} from '../lib/tenancy/offline-activation.mjs';
export async function offlineCommand(purpose,args=process.argv.slice(2)){
 let db,grant,input;try{
  if(process.platform!=='linux'||process.getuid?.()!==0||!process.stdin.isTTY||!process.stdout.isTTY)throw Error('只能在Linux服务器本机的root交互终端执行；不接受API、管道或远程数据库');
  const allowed=new Set(['--database','--super-user','--dry-run',...(purpose==='readiness'?['--accept-stages','--environment-file']:['--tenant','--all-tenants'])]),options={};
  for(let i=0;i<args.length;i++){const k=args[i];if(!allowed.has(k)||k in options)throw Error('未知或重复参数');if(['--dry-run','--all-tenants'].includes(k))options[k]=true;else{if(!args[i+1]||args[i+1].startsWith('--'))throw Error('缺少参数');options[k]=args[++i];}}
  if(!path.isAbsolute(options['--database']||'')||!options['--super-user'])throw Error('必须指定本机数据库绝对路径和超级管理员账号');const database=realpathSync(options['--database']);if([0x6969,0x517b,0xff534d42,0xfe534d42].includes(Number(statfsSync(database).type)>>>0))throw Error('不允许网络文件系统数据库');
  db=openTenantDatabase(database,{readOnly:!!options['--dry-run']});const hidden=new Writable({write(_chunk,_encoding,callback){callback();}});input=createInterface({input:process.stdin,output:hidden,terminal:true,historySize:0});process.stdout.write('超级管理员密码（不显示）：');let password=await input.question('');process.stdout.write('\n');grant=await authenticateOffline(db,options['--super-user'],password,purpose);password=undefined;
  let preview,origin,expected;if(purpose==='readiness'){const env=readFileSync(options['--environment-file']||'/etc/period-observer.env','utf8');const matches=[...env.matchAll(/^TENANCY_PUBLIC_ORIGIN=(.*)$/gm)];if(matches.length!==1)throw Error('环境文件必须明确配置唯一的TENANCY_PUBLIC_ORIGIN');if(!/^TENANCY_TRUST_PROXY=["']?1["']?\s*$/m.test(env))throw Error('Nginx部署必须配置TENANCY_TRUST_PROXY=1');origin=matches[0][1].trim().replace(/^(["'])(.*)\1$/,'$2');expected=`ENABLE TENANCY ${hostname()} ${database} HTTPS ${origin} STAGES 1,2,3,4,5,6`;}
  else{preview=activationPreview(db,grant,{tenantId:options['--tenant'],allTenants:!!options['--all-tenants']});for(const tenant of preview.tenants){console.log(JSON.stringify({tenantId:tenant.tenant_id,completed:!!tenant.completed_at}));if(!tenant.completed_at)for(const row of activationDetails(db,grant,tenant.tenant_id))console.log(JSON.stringify(row));}expected=`RESTORE AUTOMATION ${hostname()} ${database} MANIFEST ${preview.digest} TARGET ${options['--tenant']||'ALL'}`;}
  console.log('请逐字输入确认内容：\n'+expected);const confirmation=await input.question('');process.stdout.write('\n');if(confirmation!==expected)throw Error('确认内容不匹配');
  if(purpose==='readiness')console.log(JSON.stringify(enableReadiness(db,grant,{origin,confirmation,expectedConfirmation:expected,dryRun:!!options['--dry-run'],stages:options['--accept-stages']})));
  else for(const tenant of preview.tenants)if(!tenant.completed_at)console.log(JSON.stringify(restoreAutomation(db,grant,{tenantId:tenant.tenant_id,confirmation,expectedConfirmation:expected,dryRun:!!options['--dry-run']})));
 }catch(error){console.error(error.message);process.exitCode=1;}finally{input?.close();if(grant)forgetOffline(grant);db?.close();}
}
