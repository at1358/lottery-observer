import './tenant-tick-transport.mjs';
import {appendFileSync} from 'node:fs';
const previous=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input.url||input.href);
 if(url.hostname==='qa-fairness.example'){
  const [,kind,tenant]=url.pathname.split('/');appendFileSync(process.env.QA_FETCH_LOG,JSON.stringify({kind,tenant,at:new Date().toISOString()})+'\n');
  if(tenant==='default')await new Promise(resolve=>setTimeout(resolve,kind==='draw'?3000:10000));
  if(kind==='article')return new Response('<section><h2>同一栏目【绝杀一尾】</h2><p>350期:绝杀一尾【7尾】开:？00准</p></section>');
  return Response.json({year:2026,issue:'350',number:17,zodiac:'虎',drawDate:'2026-11-05',drawn_at:'2026-11-05T21:38:00+08:00'});
 }
 return previous(input,options);
};
