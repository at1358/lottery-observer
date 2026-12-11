import './wecom-transport.mjs';
import {appendFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {baoteUrl,encryptedClientResponse} from './client-document.mjs';
const previous=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input.url||input.href);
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
