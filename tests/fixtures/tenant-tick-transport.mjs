import './wecom-transport.mjs';
import {appendFileSync,readFileSync} from 'node:fs';import path from 'node:path';
const previous=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
 const url=new URL(typeof input==='string'?input:input.url||input.href),record=value=>appendFileSync(process.env.QA_FETCH_LOG,JSON.stringify(value)+'\n');
 if(url.hostname==='qa-tenant-article.example'){record({kind:'article'});return new Response(url.pathname==='/unrelated'?'<h1>本页没有资料</h1>':'<section><h2>同一栏目【绝杀一尾】</h2><p>350期:绝杀一尾【7尾】开:？00准</p></section>');}
 if(url.hostname==='qa-tenant-draw.example'){
  const tenant=url.pathname==='/a'?'a':'b',numbers=tenant==='a'?[1,2,3,4,5,6,17]:[7,8,9,10,11,12,49],zodiacs=numbers.map(n=>[...'鼠牛虎兔龙蛇马羊猴鸡狗猪'][(6-(n-1)%12+12)%12]);record({kind:'draw',tenant});
  return Response.json({year:2026,issue:'350',number:numbers[6],zodiac:zodiacs[6],numbers,zodiacs,drawDate:'2026-11-05',drawn_at:'2026-11-05T21:38:00+08:00'});
 }
 if(url.hostname==='qyapi.weixin.qq.com'&&['qa-tenant-a','qa-tenant-b'].includes(url.searchParams.get('key'))){
  const tenant=url.searchParams.get('key').endsWith('-a')?'a':'b';let controls={};try{controls=JSON.parse(readFileSync(path.join(process.env.QA_DATA_DIR,'network-controls.json'),'utf8'));}catch{}
  record({kind:'robot',tenant,content:JSON.parse(options.body).text.content});return Response.json({errcode:tenant==='b'&&controls.failB?93000:0,errmsg:'synthetic'});
 }
 return previous(input,options);
};
