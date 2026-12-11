#!/usr/bin/env node
// Standalone host monitor. Never import accounts, settings, database or audit.
import {readFileSync,writeFileSync,mkdirSync,renameSync,unlinkSync,statSync,openSync,closeSync,fsyncSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {safeFetcher} from '../lib/tenancy/ssrf.mjs';
import {certificateHealth} from './check-ip-certificate.mjs';

const titles={expiring:'IP证书剩余有效期少于3天',missing:'IP证书文件缺失',invalid:'IP证书无效或尚未生效','renewal-failed':'IP证书续期或Nginx重载失败','check-failed':'IP证书检查任务异常'};
export const TEST_CONFIRMATION='SEND-CERT-TEST';
const testContent='期数采集台证书通知测试\n服务器：8.134.37.202\n这是一条由负责人在服务器终端确认后发送的固定测试消息，不表示证书故障，不计入自动告警每日限额。';
export function validAlertWebhook(value){
 try{const u=new URL(value);return typeof value==='string'&&value===u.href&&u.protocol==='https:'&&u.hostname==='qyapi.weixin.qq.com'&&!u.port&&!u.username&&!u.password&&!u.hash&&u.pathname==='/cgi-bin/webhook/send'&&[...u.searchParams.keys()].length===1&&u.searchParams.has('key')&&/^[A-Za-z0-9_-]{1,256}$/.test(u.searchParams.get('key'));}catch{return false;}
}
export function certificateProblem(file='/etc/letsencrypt/live/8.134.37.202/fullchain.pem',now=Date.now()){
 try{const health=certificateHealth(readFileSync(file),{now});if(health.healthy)return null;if(health.remainingSeconds<3*86400)return {kind:'expiring',remainingDays:health.remainingDays};return {kind:'invalid'};}
 catch(error){return {kind:error.code==='ENOENT'?'missing':'invalid'};}
}
function reserve(directory,kind,now){
 mkdirSync(directory,{recursive:true,mode:0o700});const file=path.join(directory,'alerts.json');let state={version:1,days:{}};
 try{if(statSync(file).size>1048576)throw Error('STATE_INVALID');state=JSON.parse(readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('STATE_INVALID');}
 if(Object.keys(state).some(key=>!['version','days'].includes(key))||state.version!==1||!state.days||typeof state.days!=='object'||Array.isArray(state.days))throw Error('STATE_INVALID');
 for(const [day,counts] of Object.entries(state.days)){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!counts||typeof counts!=='object'||Array.isArray(counts))throw Error('STATE_INVALID');for(const [key,count]of Object.entries(counts))if(!Object.hasOwn(titles,key)||!Number.isInteger(count)||count<0||count>2)throw Error('STATE_INVALID');}
 const day=new Date(now+8*3600000).toISOString().slice(0,10),counts=state.days[day]||{};if((counts[kind]||0)>=2)return false;counts[kind]=(counts[kind]||0)+1;state.days[day]=counts;
 const temporary=file+'.'+randomUUID();try{const fd=openSync(temporary,'wx',0o600);try{writeFileSync(fd,JSON.stringify(state));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temporary,file);if(process.platform==='linux'){const fd=openSync(directory,'r');try{fsyncSync(fd);}finally{closeSync(fd);}}}finally{try{unlinkSync(temporary);}catch{}}
 return true;
}
// The CLI is serialized across processes by systemd's flock wrapper. Reserve
// synchronously before awaiting transport; failures consume a daily attempt.
async function deliver(content,webhook,fetchPublic){
 try{const response=await fetchPublic(webhook,{purpose:'webhook',method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({msgtype:'text',text:{content}}),redirect:'error',timeout:10000,maxBytes:65536});const value=await response.json();return response.ok&&value.errcode===0;}catch{return false;}
}
// Only the local, root/TTY-gated CLI uses this path. No quota file is opened.
export async function testCertificateAlert({confirm,webhook=process.env.CERT_ALERT_WEBHOOK,fetchPublic=safeFetcher()}={}){
 if(typeof confirm!=='function'||await confirm()!==TEST_CONFIRMATION)return {status:'cancelled',kind:'test'};
 if(!validAlertWebhook(webhook))return {status:'failed',reason:'configuration'};
 return await deliver(testContent,webhook,fetchPublic)?{status:'sent',kind:'test'}:{status:'failed',reason:'delivery',kind:'test'};
}
export async function notifyCertificateProblem({problem,webhook=process.env.CERT_ALERT_WEBHOOK,stateDirectory='/var/lib/period-observer-cert-monitor',now=Date.now(),fetchPublic=safeFetcher()}={}){
 if(!problem||!Object.hasOwn(titles,problem.kind))return {status:'ignored'};
 if(!validAlertWebhook(webhook))return {status:'failed',reason:'configuration'};
 try{if(!reserve(stateDirectory,problem.kind,now))return {status:'limited',kind:problem.kind};}catch{return {status:'failed',reason:'state'};}
 const remaining=typeof problem.remainingDays==='number'&&Number.isFinite(problem.remainingDays)?`，剩余约${problem.remainingDays}天`:'';
 const content=`期数采集台证书告警\n服务器：8.134.37.202\n${titles[problem.kind]}${remaining}\n请检查证书、续期与Nginx日志。同一问题每天最多通知2次（北京时间）。`;
 return await deliver(content,webhook,fetchPublic)?{status:'sent',kind:problem.kind}:{status:'failed',reason:'delivery',kind:problem.kind};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{const mode=process.argv[2];if(process.argv.length!==3)throw Error('ARGUMENTS');if(mode==='validate'){if(!validAlertWebhook(process.env.CERT_ALERT_WEBHOOK))throw Error('CONFIGURATION');console.log('Certificate alert configuration format valid; no message sent');}
 else if(mode==='test'){
  if(process.platform!=='linux'||process.getuid?.()!==0||!process.stdin.isTTY||!process.stdout.isTTY)throw Error('LOCAL_TERMINAL');
  const terminal=createInterface({input:process.stdin,output:process.stdout,terminal:true,historySize:0});
  try{const result=await testCertificateAlert({confirm:()=>terminal.question('确认只向独立证书机器人发送一条测试消息，请输入 '+TEST_CONFIRMATION+'：')});console.log(JSON.stringify(result));if(result.status!=='sent')process.exitCode=1;}finally{terminal.close();}
 }
 else{if(process.platform!=='linux'||process.getuid?.()!==0||!['period-observer-cert-renew.service','period-observer-cert-check.service'].includes(mode))throw Error('MODE');const problem=mode==='period-observer-cert-renew.service'?{kind:'renewal-failed'}:certificateProblem()||{kind:'check-failed'};const result=await notifyCertificateProblem({problem});console.log(JSON.stringify(result));if(result.status==='failed')process.exitCode=1;}}
 catch{console.error('Certificate alert failed: check local configuration and monitor state');process.exitCode=1;}
}
