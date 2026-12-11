#!/usr/bin/env node
// Private Linux rehearsal only: synthetic downloads, isolated ports and certificate.
import {mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
const root=realpathSync(process.argv[2]||'');
if(process.platform!=='linux'||process.getuid?.()!==0||!/^\/root\/private\/stage6-[a-f0-9]{32}$/.test(root))throw Error('PRIVATE_REHEARSAL_REQUIRED');
process.umask(0o077);
const work=path.join(root,'nginx-release-check');mkdirSync(work,{mode:0o700});
const download=path.join(work,'downloads'),webroot=path.join(work,'webroot');
mkdirSync(download,{mode:0o700});mkdirSync(path.join(webroot,'.well-known/acme-challenge'),{recursive:true,mode:0o700});
writeFileSync(path.join(download,'latest.json'),JSON.stringify({versionName:'1.2.0',versionCode:3}));
writeFileSync(path.join(download,'PeriodObserver-1.2.0.apk'),'PRIVATE_SYNTHETIC_APK');
writeFileSync(path.join(webroot,'.well-known/acme-challenge/probe'),'PRIVATE_ACME_PROBE');
writeFileSync(path.join(work,'maintenance'),'private test only');
const cert=path.join(work,'cert.pem'),key=path.join(work,'key.pem');
if(spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=8.134.37.202','-addext','subjectAltName=IP:8.134.37.202'],{stdio:'ignore'}).status!==0)throw Error('ISOLATED_CERT_FAILED');
let template=readFileSync(path.join(root,'app/deploy/tenancy-https.conf.example'),'utf8');
template=template.replace('listen 80;','listen 127.0.0.1:5444;').replace('listen 443 ssl;','listen 127.0.0.1:5443 ssl;').replaceAll('/etc/letsencrypt/live/8.134.37.202/fullchain.pem',cert).replaceAll('/etc/letsencrypt/live/8.134.37.202/privkey.pem',key).replaceAll('/var/www/period-observer-app/',download+'/').replaceAll('/var/www/letsencrypt',webroot).replaceAll('/run/period-observer-maintenance',path.join(work,'maintenance'));
const config=path.join(work,'nginx.conf'),maps=readFileSync(path.join(root,'app/deploy/mobile-routing.conf'),'utf8');
writeFileSync(config,`pid ${work}/nginx.pid; error_log ${work}/error.log; events {} http { access_log off; ${maps}\n${template}\n}`);
if(spawnSync('nginx',['-t','-p',work,'-c',config],{stdio:'ignore'}).status!==0)throw Error('ISOLATED_NGINX_TEMPLATE_INVALID');
const proxy=spawn('nginx',['-p',work,'-c',config,'-g','daemon off; master_process off;'],{stdio:'ignore'}),checks={};
try{
 await new Promise(resolve=>setTimeout(resolve,300));
 for(const tls of [false,true]){
  const prefix=tls?'https':'http',port=tls?5443:5444;
  const request=(uri,method='GET')=>{
   const args=['--silent','--show-error','--max-time','10','--noproxy','*','-H','Host: 8.134.37.202','-X',method,'-w','\n%{http_code}',...(tls?['--cacert',cert,'--resolve',`8.134.37.202:${port}:127.0.0.1`]:[]),`${prefix}://${tls?'8.134.37.202':'127.0.0.1'}:${port}${uri}`];
   const r=spawnSync('curl',args,{encoding:'utf8'});if(r.status!==0)throw Error('ISOLATED_HTTPS_REQUEST_FAILED');
   const at=r.stdout.lastIndexOf('\n');return {status:Number(r.stdout.slice(at+1)),body:r.stdout.slice(0,at)};
  };
  const manifest=request('/app-downloads/latest.json');checks[prefix+'ManifestDuringMaintenance']=manifest.status===200&&JSON.parse(manifest.body).versionCode===3;
  const apk=request('/app-downloads/PeriodObserver-1.2.0.apk');checks[prefix+'ApkDuringMaintenance']=apk.status===200&&apk.body==='PRIVATE_SYNTHETIC_APK';
  const challenge=request('/.well-known/acme-challenge/probe');checks[prefix+'AcmeDuringMaintenance']=challenge.status===200&&challenge.body==='PRIVATE_ACME_PROBE';
  checks[prefix+'ManifestPostDenied']=request('/app-downloads/latest.json','POST').status===403;
  checks[prefix+'BusinessClosed']=request('/api/state').status===(tls?503:308);
  if(tls)checks.httpsBackupClosed=request('/api/platform/backups/probe').status===503;
 }
 const report={completed:Object.values(checks).every(Boolean),privateCopy:true,realNginx:true,explicitCertificateTrust:true,checks};
 writeFileSync(path.join(root,'nginx-release-report.json'),JSON.stringify(report,null,2),{mode:0o600});
 console.log(JSON.stringify(report));if(!report.completed)process.exitCode=2;
}finally{proxy.kill();await new Promise(resolve=>{if(proxy.exitCode!==null||proxy.signalCode)return resolve();proxy.once('exit',resolve);});}
