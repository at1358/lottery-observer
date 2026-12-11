import {hostFetch as fetch} from './host-fetch.mjs';
// Explicit local, synthetic UI preview. The loopback gateway supplies only
// disposable fixture sessions so no real credentials or HTTPS exceptions enter
// a browser. Not imported by application code or production packaging.
import http from 'node:http';import {spawn} from 'node:child_process';import {writeFileSync,readFileSync} from 'node:fs';import path from 'node:path';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './tenant-database.mjs';
const f=await tenantFixture(),upstream='http://127.0.0.1:5295',origin='https://qa-ui.invalid',actorFile=path.resolve('outputs/stage4-preview-actor.txt');
acceptAllStagesForIsolatedTest(f.db);f.db.exec("UPDATE sources SET enabled=0; DELETE FROM settings WHERE key LIKE 'customMaterialPlan:%' OR key LIKE 'combination%' OR key LIKE 'simulation%'");writeFileSync(actorFile,'platform');
const server=spawn(process.execPath,['dist-linux/server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'5295',DATA_DIR:f.directory,TENANCY_BACKEND_ENABLED:'1',TENANCY_PUBLIC_ORIGIN:origin,TENANCY_TRUST_PROXY:'1'},stdio:'ignore'});
for(let i=0;i<80;i++){try{if((await fetch(upstream)).ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
const sessions={};for(const [key,username] of [['platform','admin'],['tenant','tenantadmin'],['viewer','viewer']]){const r=await fetch(upstream+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-proto':'https','x-forwarded-host':'qa-ui.invalid',host:'qa-ui.invalid'},body:JSON.stringify({username,password:f.password})});if(!r.ok)throw Error('Synthetic login failed');sessions[key]=r.headers.get('set-cookie').split(';')[0];}
const proxy=http.createServer(async(req,res)=>{try{const actor=readFileSync(actorFile,'utf8').trim(),chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks),headers={...req.headers,'x-forwarded-proto':'https','x-forwarded-host':'qa-ui.invalid',host:'qa-ui.invalid',cookie:sessions[actor]||sessions.viewer};delete headers.connection;delete headers['content-length'];if(headers.origin)headers.origin=origin;const response=await fetch(upstream+req.url,{method:req.method,headers,...body.length?{body}: {}});res.statusCode=response.status;for(const [key,value] of response.headers)if(!['set-cookie','content-encoding','content-length','transfer-encoding'].includes(key))res.setHeader(key,value);res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(502);res.end('Local fixture unavailable');}});
await new Promise(resolve=>proxy.listen(5297,'127.0.0.1',resolve));console.log('Synthetic UI preview ready: http://127.0.0.1:5297');
const close=()=>{proxy.closeAllConnections();proxy.close();server.kill();f.close();};process.once('SIGINT',()=>{close();process.exit(0);});process.once('SIGTERM',()=>{close();process.exit(0);});

process.stdin.resume();process.stdin.once('data',()=>{close();process.exit(0);});
