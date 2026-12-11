#!/usr/bin/env node
import {migrateLinuxTenancy} from '../lib/tenancy/migration.mjs';
import {precheckLinuxTenancy} from '../lib/tenancy/precheck.mjs';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
const args = process.argv.slice(2), options = {};
const flags = new Set(['--database','--backup-directory','--promote-user','--precheck','--dry-run','--confirm-upgrade']);
try {
  for (let i=0; i<args.length; i++) {
    const flag=args[i];
    if (!flags.has(flag)) throw Error('未知参数：'+flag);
    if (['--precheck','--dry-run','--confirm-upgrade'].includes(flag)) options[flag]=true;
    else { if(!args[i+1] || args[i+1].startsWith('--')) throw Error('缺少参数值：'+flag); options[flag]=args[++i]; }
  }
  if(['--precheck','--dry-run','--confirm-upgrade'].filter(flag=>options[flag]).length!==1)throw Error('请选择唯一模式：--precheck、--dry-run 或 --confirm-upgrade');
  if(options['--precheck']){
    const report=await precheckLinuxTenancy({databasePath:options['--database'],promoteUser:options['--promote-user']});
    console.log(JSON.stringify(report,null,2));process.exitCode=report.readyForMigration?0:2;
  }else{
  if(!process.stdin.isTTY)throw Error('必须在交互终端输入备份口令；不接受命令行、环境变量或文件口令');
  const hidden=new Writable({write(_chunk,_encoding,callback){callback();}});
  const input=createInterface({input:process.stdin,output:hidden,terminal:true});
  let passphrase;
  try{
    process.stderr.write('输入加密备份口令（至少12字符，不显示）：');passphrase=await input.question('');
    process.stderr.write('\n再次输入：');const repeated=await input.question('');
    if(repeated!==passphrase)throw Error('两次口令不一致');
  }finally{input.close();process.stderr.write('\n');}
  console.log(JSON.stringify(await migrateLinuxTenancy({databasePath:options['--database'],backupDirectory:options['--backup-directory'],promoteUser:options['--promote-user'],backupPassphrase:passphrase,dryRun:!!options['--dry-run']}),null,2));
  }
} catch(error) { console.error(error.message); process.exitCode=1; }
