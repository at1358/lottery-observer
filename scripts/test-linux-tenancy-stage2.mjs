// Isolated legacy single-tenant regressions against the Linux-target build.
// All external traffic is replaced by checked local fixtures, including WeCom.
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const groups={
 legacy:['management','reference','encrypted-source','combination','latest-verification','recheck-push','relocation-history','entry-results','redirect-source','kingdom-zodiacs','failure-push','custom-material','custom-combination','hourly-recovery','custom-material-schedule','simulation','combination-repair','manual-numbers-entry','custom-base','bulk-source-schedule','tail-fallback','history-scope-display','published-document','source-alerts','source-alert-schedule','combination-predraw-push','hostname-form','client-document','first-complete','ranking-summary','manual-zodiacs','trash-purge','source-transport','mobile-routes','source-latest-loss','quick-combination','checked-lines','cost-ledger'],
 zodiac:['management','ranking-summary','ranking-zodiac-legacy'],
 collector:['management','source-crawl-batch','collector-recovery'],
 probability:['management','probability-forecast'],sessions:['management','app-session'],readonly:['management','read-only-get'],
 score15:['management','combination-score'],
};
const selected=process.argv.slice(2);if(selected.some(name=>!Object.hasOwn(groups,name)))throw Error('Unknown local regression group');
const childExit=child=>new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>code===0?resolve():reject(Error('Local QA process failed: '+(signal||code))));});
for(const group of selected.length?selected:Object.keys(groups)){
 const dataDir=path.resolve('outputs','stage2-'+group+'-'+crypto.randomUUID());mkdirSync(dataDir,{recursive:true});
 const log=path.join(dataDir,'mock-deliveries.jsonl');writeFileSync(log,'');
 const env={...process.env,HOST:'127.0.0.1',PORT:'5296',DATA_DIR:dataDir,MIGRATIONS_DIR:path.resolve('drizzle'),BOOTSTRAP_ADMIN_TOKEN:'local-test-bootstrap-only',COLLECTOR_SERVICE_TOKEN:'local-test-service-only',QA_BASE_URL:'http://127.0.0.1:5296',QA_DATA_DIR:dataDir,QA_WECOM_LOG:log,QA_CLOCK_FILE:path.join(dataDir,'qa-clock.txt'),QA_FETCH_LOG:path.join(dataDir,'fetch-attempts.jsonl')};
 writeFileSync(env.QA_CLOCK_FILE,JSON.stringify({base:'2026-11-05T10:00:00+08:00',startedAt:Date.now()}));
 const preload=pathToFileURL(path.resolve('tests/fixtures/'+(group==='collector'?'collector-recovery':'wecom-transport')+'.mjs')).href;
 const server=spawn(process.execPath,['--import',preload,'dist-linux/server.js'],{env,stdio:['ignore','pipe','pipe']});
 let errors='';server.stdout.on('data',()=>{});server.stderr.on('data',d=>{errors=(errors+d).slice(-4000);});
 try{
  let ready=false;for(let i=0;i<80;i++){
   if(server.exitCode!==null)throw Error('Isolated QA server exited: '+errors);
   try{if((await fetch(env.QA_BASE_URL)).ok){ready=true;break;}}catch{}
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(!ready)throw Error('Isolated QA server not ready: '+errors);
  for(const name of groups[group]){console.log('RUN '+group+': '+name);await childExit(spawn(process.execPath,['--import',preload,'tests/'+name+'-workflow.mjs'],{env,stdio:'inherit'}));}
  console.log('PASS group '+group+'; local data: '+dataDir);
 }finally{server.kill();await new Promise(resolve=>{if(server.exitCode!==null||server.signalCode)return resolve();server.once('exit',resolve);});}
}
console.log('PASS: all selected isolated regression groups');
