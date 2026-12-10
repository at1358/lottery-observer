import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import {publicAddress,publicTarget,safeFetcher} from '../lib/tenancy/ssrf.mjs';
import {requireTenantHttps} from '../lib/tenancy/https-policy.mjs';
const lookup=async()=>[{address:'93.184.216.34',family:4}];
test('public-address policy blocks metadata, private/reserved IPs and IPv6 transition bypasses',()=>{
  for(const address of ['127.0.0.1','10.0.0.1','169.254.169.254','100.100.100.200','172.16.0.1','192.168.1.1','192.0.2.1','198.18.0.1','224.0.0.1','::1','::ffff:127.0.0.1','64:ff9b::a00:1','2002:7f00:1::','2001:db8::1','fc00::1','fe80::1'])assert.equal(publicAddress(address),false,address);
  for(const address of ['93.184.216.34','8.8.8.8','2606:4700:4700::1111'])assert.equal(publicAddress(address),true,address);
});
test('all DNS answers and canonicalized URLs are checked; WeCom host/path/protocol allowlist is exact',async()=>{
  for(const url of ['http://127.1','http://2130706433','http://0x7f000001','http://localhost','http://x.internal','file:///etc/passwd','http://user:password@example.com'])await assert.rejects(publicTarget(url,{lookup}),e=>e.code==='SSRF_BLOCKED');
  await assert.rejects(publicTarget('https://example.com',{lookup:async()=>[{address:'8.8.8.8'},{address:'10.0.0.1'}]}),e=>e.code==='SSRF_BLOCKED');
  for(const url of ['http://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test','https://qyapi.weixin.qq.com.evil.com/cgi-bin/webhook/send?key=test','https://qyapi.weixin.qq.com:8443/cgi-bin/webhook/send?key=test','https://qyapi.weixin.qq.com/else?key=test'])await assert.rejects(publicTarget(url,{purpose:'webhook',lookup}),e=>e.code==='SSRF_BLOCKED');
  assert.equal((await publicTarget('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=local-test-only',{purpose:'webhook',lookup})).url.hostname,'qyapi.weixin.qq.com');
});
test('validated address is pinned, TLS verification stays on and redirects are revalidated before connecting',async()=>{
  const connections=[];
  const connect=(url,options,callback)=>{
    const request=new EventEmitter();request.destroy=()=>{};request.end=()=>{
      options.lookup(url.hostname,{all:true},(error,addresses)=>{assert.ifError(error);connections.push({url,options,addresses});});
      const incoming=Readable.from([Buffer.from('ok')]);incoming.statusCode=302;incoming.headers={location:'http://127.0.0.1/admin'};queueMicrotask(()=>callback(incoming));
    };return request;
  };
  await assert.rejects(safeFetcher({lookup,connect})('https://example.com'),e=>e.code==='SSRF_BLOCKED');
  assert.equal(connections.length,1);assert.equal(connections[0].addresses[0].address,'93.184.216.34');assert.equal(connections[0].options.rejectUnauthorized,true);assert.equal(connections[0].options.servername,'example.com');
});
test('HTTPS gate rejects HTTP configuration and untrusted forwarding; configured local proxy is explicit',()=>{
  const request=new Request('http://localhost/login',{headers:{'x-forwarded-proto':'https','x-forwarded-host':'observer.example.com'}}),settings={publicOrigin:'https://observer.example.com'};
  assert.throws(()=>requireTenantHttps(request,{publicOrigin:'http://observer.example.com'}),e=>e.status===503);
  assert.throws(()=>requireTenantHttps(request,settings),e=>e.status===403);
  assert.throws(()=>requireTenantHttps(request,{...settings,trustedProxy:true,remoteAddress:'8.8.8.8'}),e=>e.status===403);
  requireTenantHttps(request,{...settings,trustedProxy:true,remoteAddress:'127.0.0.1'});
  requireTenantHttps(new Request('https://observer.example.com/login'),settings);
});
