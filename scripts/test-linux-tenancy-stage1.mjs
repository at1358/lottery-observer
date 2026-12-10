import {spawn,spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const dataDir=path.resolve('outputs','tenancy-stage1-qa-'+crypto.randomUUID());mkdirSync(dataDir,{recursive:true});
const log=path.join(dataDir,'mock-deliveries.jsonl');writeFileSync(log,'');
const env={...process.env,HOST:'127.0.0.1',PORT:'5291',DATA_DIR:dataDir,MIGRATIONS_DIR:path.resolve('drizzle'),BOOTSTRAP_ADMIN_TOKEN:'local-test-bootstrap-only',COLLECTOR_SERVICE_TOKEN:'local-test-service-only',QA_BASE_URL:'http://127.0.0.1:5291',QA_DATA_DIR:dataDir,QA_WECOM_LOG:log,QA_CLOCK_FILE:path.join(dataDir,'qa-clock.txt'),QA_FETCH_LOG:path.join(dataDir,'fetch-attempts.jsonl')};
writeFileSync(env.QA_CLOCK_FILE,JSON.stringify({base:'2026-11-05T10:00:00+08:00',startedAt:Date.now()}));
const preload=pathToFileURL(path.resolve('tests/fixtures/wecom-transport.mjs')).href;
const workflows=process.argv.slice(2);
if(workflows.some(name=>!/^[-a-z0-9]+-workflow$/.test(name)))throw Error('Invalid local workflow name');
const server=spawn(process.execPath,['--import',preload,'dist-linux/server.js'],{env,stdio:['ignore','pipe','pipe']});
let errors='';server.stdout.on('data',()=>{});server.stderr.on('data',d=>{errors+=d;});
try{
  let ready=false;
  for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('QA server exited: '+errors);try{const response=await fetch(env.QA_BASE_URL);if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,500));}
  if(!ready)throw Error('QA server did not become ready: '+errors);
  for(const name of ['management-workflow',...(workflows.length?workflows:['read-only-get-workflow'])]){
    const result=spawnSync(process.execPath,['--import',preload,'tests/'+name+'.mjs'],{env,stdio:'inherit'});
    if(result.status!==0)throw Error(name+' failed ('+result.status+')');
  }
  console.log('PASS: stage 1 isolated HTTP regression. Data: '+dataDir);
}finally{server.kill();}
