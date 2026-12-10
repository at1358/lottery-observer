import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {Readable} from 'node:stream';
import {safeFetcher} from '../lib/tenancy/ssrf.mjs';import {publicResponseCache} from '../lib/tenancy/public-response-cache.mjs';
import {publicConnectionGate} from '../lib/tenancy/connection-gate.mjs';
const lookup=async()=>[{address:'93.184.216.34',family:4},{address:'2001::c085:4dbf',family:6}];
function fixture(){let calls=0;const responseCache=publicResponseCache(),connect=(url,options,callback)=>{calls++;options.lookup(url.hostname,{all:true},(error,rows)=>{assert.ifError(error);assert.deepEqual(rows,[{address:'93.184.216.34',family:4}]);});const request=new EventEmitter();request.destroy=()=>{};request.end=()=>setTimeout(()=>{const response=Readable.from([Buffer.from(url.pathname==='/redirect'?'':'body')]);response.statusCode=url.pathname==='/redirect'?302:200;response.headers=url.pathname==='/redirect'?{location:'https://second.example/body'}:{};callback(response);},10);return request;};return {responseCache,connect,calls:()=>calls};}
test('scheduled anonymous GETs coalesce bytes, manual/POST/webhook do not; one aborted waiter cannot abort another tenant',async()=>{
 const f=fixture(),fetch=safeFetcher({lookup,connect:f.connect,responseCache:f.responseCache}),abort=new AbortController();
 const first=fetch('https://public.example/body',{sharePublic:true,signal:abort.signal}),second=fetch('https://public.example/body',{sharePublic:true});abort.abort();await assert.rejects(first,e=>e.name==='AbortError');assert.equal(await(await second).text(),'body');assert.equal(f.calls(),1);
 assert.equal(await(await fetch('https://public.example/body',{sharePublic:true})).text(),'body');assert.equal(f.calls(),1);
 await fetch('https://public.example/body');await fetch('https://public.example/body');assert.equal(f.calls(),3);
 await fetch('https://public.example/body',{method:'POST',body:'x',sharePublic:true});await fetch('https://public.example/body',{method:'POST',body:'x',sharePublic:true});assert.equal(f.calls(),5);
 for(let i=0;i<2;i++)await fetch('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=qa-only-robot-key-001',{purpose:'webhook',method:'POST',body:'{}',sharePublic:true});assert.equal(f.calls(),7);
 for(const body of ['one','two'])await fetch('https://public.example/body',{body,sharePublic:true});assert.equal(f.calls(),9);
 for(let i=0;i<2;i++)await fetch('https://public.example/body?token=local-only',{sharePublic:true});assert.equal(f.calls(),11);
 for(let i=0;i<2;i++)await fetch('https://public.example/body',{sharePublic:true,headers:{'x-api-key':'local-only'}});assert.equal(f.calls(),13);
});
test('cache hits and cached redirects revalidate DNS; private results still reject and cached data cannot bypass limits',async()=>{
 const f=fixture();let bad=false;const fetch=safeFetcher({lookup:async(host,opts)=>bad&&host==='second.example'?[{address:'127.0.0.1',family:4}]:lookup(host,opts),connect:f.connect,responseCache:f.responseCache});
 await fetch('https://public.example/redirect',{sharePublic:true});assert.equal(f.calls(),2);bad=true;await assert.rejects(()=>fetch('https://public.example/redirect',{sharePublic:true}),e=>e.code==='SSRF_BLOCKED');assert.equal(f.calls(),2);
 const bounded=publicResponseCache({maxEntries:2,maxBytes:8});let loads=0;const load=async()=>({status:200,headers:new Headers(),data:Buffer.from('four')});
 for(const key of ['a','b','c'])await bounded.load(key,async()=>{loads++;return load();});assert.equal(bounded.inspect().entries,2);assert.equal(bounded.inspect().bytes,8);const row=await bounded.load('c',load);row.data[0]=0;assert.equal((await bounded.load('c',load)).data.toString(),'four');assert.equal(loads,3);
 const short=publicResponseCache({ttlMs:1});let refreshed=0;const fresh=()=>{refreshed++;return load();};await short.load('x',fresh);await new Promise(resolve=>setTimeout(resolve,5));await short.load('x',fresh);assert.equal(refreshed,2);
 const disabled=publicResponseCache();for(const headers of [{'cache-control':'private'},{'cache-control':'no-store'},{'cache-control':'no-cache'},{'cache-control':'max-age=0'}])await disabled.load(JSON.stringify(headers),async()=>({status:200,headers:new Headers(headers),data:Buffer.from('x')}));assert.equal(disabled.inspect().entries,0);
});
test('live connection starts are spaced per URL, bounded, and cannot queue past their deadline',async()=>{
 let now=Date.now();const waits=[],gate=publicConnectionGate({clock:()=>now,wait:async ms=>waits.push(ms),maxKeys:2});
 await gate('wss://one.example/feed',now+1000);await gate('wss://one.example/feed',now+1000);await gate('wss://two.example/feed',now+1000);assert.deepEqual(waits,[250]);
 await assert.rejects(()=>gate('wss://one.example/feed',now+400));await assert.rejects(()=>gate('wss://three.example/feed',now+1000));now+=31000;await gate('wss://three.example/feed',now+1000);
});
