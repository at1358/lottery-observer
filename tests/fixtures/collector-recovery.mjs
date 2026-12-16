import './wecom-transport.mjs';
import {appendFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {baoteUrl,encryptedClientResponse} from './client-document.mjs';
import {clientScript} from './client-document.mjs';
let dispatches=0;
const previous=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input.url||input.href);
 if(url.href==='https://h3.wanpz.com/script/490107/dynamic_500069_1.js'){
  const title='<div class="list-title">广西汇《稳赚15码》<span class="dauyuming"></span><span class="dityuming"></span>.com</div>';
  return new Response(clientScript('<div id="yxym">'+title+'<p>349期:∧稳赚15码——开:？00中<br>(07 10 11 12 19 20 22 26 27 31 34 39 40 42 48)</p></div>').replaceAll('G_dynamic_2031909_1','G_dynamic_500069_1'));
 }
 if(url.hostname==='qa-recovery-lines.example')return new Response('<a href="https://qa-'+(++dispatches===1?'expired':'fresh')+'.example/">线路入口</a>');
 if(url.hostname==='qa-expired.example')throw Object.assign(Error('fetch failed'),{cause:{code:'ETIMEDOUT'}});
 if(url.hostname==='qa-fresh.example')return new Response('<section><h2>各显神通【绝杀⑩码】</h2><p>349期:绝杀⑩码【08 20 32 44 03 15 27 39 02 14】开:？00准</p></section>');
 if(url.hostname==='qa-recovery-entry.example')return new Response(null,{status:302,headers:{Location:'http://127.0.0.1/admin'}});
 if(url.hostname==='qa-recovery-body.example')return new Response(readFileSync(path.join(process.env.QA_DATA_DIR,'recovery-body.html')));
 if(url.hostname==='qa-recovery-public-entry.example'){
  let mode;try{mode=readFileSync(path.join(process.env.QA_DATA_DIR,'recovery-public-entry-mode.txt'),'utf8');}catch{}
  if(mode==='unsupported-redirect')return new Response(null,{status:301,headers:{Location:'http://0.0.0.0'}});
  return new Response('<title>安全验证</title>请拖动滑块');
 }
 if(url.href===baoteUrl){
  const marker=path.join(process.env.QA_DATA_DIR,'recovery-widget-mode.txt');let mode;try{mode=readFileSync(marker,'utf8');}catch{}
  if(mode){
   appendFileSync(process.env.QA_FETCH_LOG,JSON.stringify({kind:'recovery-widget',referer:options.headers.Referer})+'\n');
   if(mode==='challenge')return new Response('<title>Security</title><script src="/.cdn/challenge/verify"></script>');
   if(options.headers.Referer!=='https://qa-recovery-public-entry.example/')throw Error('Public document lost its configured entry Referer');
   const r=encryptedClientResponse();return new Response(r.text,{headers:{iv:r.iv}});
  }
 }
 return previous(input,options);
};
