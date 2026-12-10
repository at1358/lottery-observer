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

test('IPv4 CIDR boundaries do not reject neighboring public ranges',()=>{
  const denied=[
    '0.0.0.0','0.255.255.255','10.0.0.0','10.255.255.255',
    '100.64.0.0','100.127.255.255','127.0.0.0','127.255.255.255',
    '169.254.0.0','169.254.255.255','172.16.0.0','172.31.255.255',
    '192.0.0.0','192.0.0.1','192.0.0.255','192.0.2.0','192.0.2.1','192.0.2.255',
    '192.88.99.0','192.88.99.255','192.168.0.0','192.168.255.255',
    '198.18.0.0','198.19.255.255','198.51.100.0','198.51.100.255',
    '203.0.113.0','203.0.113.255','224.0.0.0','239.255.255.255','240.0.0.0','255.255.255.255',
  ];
  const allowed=[
    '1.0.0.0','9.255.255.255','11.0.0.0','100.63.255.255','100.128.0.0',
    '126.255.255.255','128.0.0.0','169.253.255.255','169.255.0.0','172.15.255.255','172.32.0.0',
    '191.255.255.255','192.0.1.0','192.0.1.255','192.0.3.0','192.0.78.1','192.2.1.1',
    '192.88.98.255','192.88.100.0','192.167.255.255','192.169.0.0',
    '198.17.255.255','198.20.0.0','198.51.99.255','198.51.101.0',
    '203.0.112.255','203.0.114.0','223.255.255.255',
  ];
  for(const address of denied)assert.equal(publicAddress(address),false,address);
  for(const address of allowed)assert.equal(publicAddress(address),true,address);
});

test('IPv6 documentation and transition prefix boundaries match their CIDR lengths',()=>{
  for(const address of ['2001::','2001::c085:4dbf','2001:1ff:ffff:ffff:ffff:ffff:ffff:ffff','2001:db8::','2001:db8:ffff:ffff:ffff:ffff:ffff:ffff','2002::','2002:ffff:ffff:ffff:ffff:ffff:ffff:ffff','3fff::','3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff'])assert.equal(publicAddress(address),false,address);
  for(const address of ['2000:ffff:ffff:ffff:ffff:ffff:ffff:ffff','2001:200::','2001:db7:ffff:ffff:ffff:ffff:ffff:ffff','2001:db9::','2003::','3ffe:ffff:ffff:ffff:ffff:ffff:ffff:ffff','3fff:1000::','3fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'])assert.equal(publicAddress(address),true,address);
});

test('public A plus polluted Teredo AAAA is allowed and only remaining IPv4 candidates can connect',async()=>{
  const addresses=[{address:'2001::c085:4dbf',family:6},{address:'3.33.198.187',family:4},{address:'13.248.144.169',family:4}];
  const mixedLookup=async()=>addresses;
  const target=await publicTarget('https://example.com/private?token=do-not-record',{lookup:mixedLookup});
  assert.deepEqual(target.droppedAddresses,['2001::c085:4dbf']);
  assert.deepEqual(target.addresses,addresses.slice(1));
  const connections=[];
  const connect=(url,options,callback)=>{
    const request=new EventEmitter();request.destroy=()=>{};request.end=()=>{
      options.lookup(url.hostname,{all:true},(error,candidates)=>{assert.ifError(error);connections.push(candidates);});
      options.lookup(url.hostname,{},(error,address,family)=>{assert.ifError(error);assert.equal(address,'3.33.198.187');assert.equal(family,4);});
      options.lookup(url.hostname,{family:6},error=>assert.ok(error));
      const incoming=Readable.from([Buffer.from('ok')]);incoming.statusCode=200;incoming.headers={};queueMicrotask(()=>callback(incoming));
    };return request;
  };
  for(const purpose of ['collector','draw-json'])assert.equal(await(await safeFetcher({lookup:mixedLookup,connect})('https://example.com',{purpose})).text(),'ok');
  assert.deepEqual(connections,[addresses.slice(1),addresses.slice(1)]);
});

test('IPv4 is preferred for collector, draw JSON and draw WebSocket after exact /32 filtering',async()=>{
  const addresses=[{address:'2606:4700:4700::1111',family:6},{address:'2001:0000:0000:0000:0000:0000:c085:4dbf',family:6},{address:'2001:0:abcd::1',family:6},{address:'2001::9df0:23',family:6},{address:'8.8.8.8',family:4}];
  for(const purpose of ['collector','draw-json','draw-websocket']){
    const target=await publicTarget(purpose==='draw-websocket'?'wss://example.com':'https://example.com',{purpose,lookup:async()=>addresses});
    assert.deepEqual(target.addresses,[addresses[4],addresses[0]]);
    assert.deepEqual(target.droppedAddresses,addresses.slice(1,4).map(row=>row.address));
  }
  const target=await publicTarget('https://example.com',{lookup:async()=>[{address:'192.0.78.1',family:4},{address:'192.2.1.1',family:4}]});
  assert.equal(target.addresses.length,2);assert.deepEqual(target.droppedAddresses,[]);
});

test('any remaining nonpublic address still rejects the whole mixed DNS result before connecting',async()=>{
  let connections=0;
  const connect=()=>{connections++;throw Error('must not connect');};
  for(const address of ['10.0.0.1','127.0.0.1','169.254.169.254','192.168.1.1','fe80::1','fc00::1','2002::1','::ffff:8.8.8.8','2001:db8::1','192.0.2.1','3fff::1','2001:1::1']){
    const lookup=async()=>[{address:'8.8.8.8',family:4},{address:'2001::c085:4dbf',family:6},{address}];
    await assert.rejects(safeFetcher({lookup,connect})('https://example.com'),e=>{assert.equal(e.code,'SSRF_BLOCKED');assert.deepEqual(e.droppedAddresses,['2001::c085:4dbf']);return true;},address);
  }
  assert.equal(connections,0);
});

test('empty DNS or only polluted /32 answers are rejected and record only dropped IPs',async()=>{
  for(const rows of [[],[{address:'2001::c085:4dbf',family:6}],[{address:'2001::',family:6},{address:'2001:0000:abcd::1',family:6}]]){
    await assert.rejects(publicTarget('https://example.com',{lookup:async()=>rows}),e=>{
      assert.equal(e.code,'SSRF_BLOCKED');assert.deepEqual(e.droppedAddresses,rows.map(row=>row.address));return true;
    });
  }
});

test('every redirect resolves and filters again; nonpublic or all-polluted next hops never connect',async()=>{
  for(const second of [
    [{address:'2001::9df0:23',family:6},{address:'93.184.216.34',family:4}],
    [{address:'8.8.8.8',family:4},{address:'10.0.0.1',family:4}],
    [{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}],
    [{address:'8.8.8.8',family:4},{address:'fe80::1',family:6}],
    [{address:'2001::c085:4dbf',family:6}],
  ]){
    const resolutions=[],connections=[];
    const lookup=async host=>{resolutions.push(host);return resolutions.length===1?[{address:'2001::c085:4dbf',family:6},{address:'8.8.8.8',family:4}]:second;};
    const connect=(url,options,callback)=>{
      const request=new EventEmitter();request.destroy=()=>{};request.end=()=>{
        options.lookup(url.hostname,{all:true},(error,candidates)=>{assert.ifError(error);connections.push(candidates);});
        const incoming=Readable.from([Buffer.from('ok')]);incoming.statusCode=connections.length===1?302:200;incoming.headers=connections.length===1?{location:'/next'}:{};queueMicrotask(()=>callback(incoming));
      };return request;
    };
    const result=safeFetcher({lookup,connect})('https://example.com/start');
    if(second[0].address==='2001::9df0:23'){
      assert.equal(await(await result).text(),'ok');assert.deepEqual(connections[1],[second[1]]);
    }else{await assert.rejects(result,e=>e.code==='SSRF_BLOCKED');assert.equal(connections.length,1);}
    assert.deepEqual(resolutions,['example.com','example.com']);assert.deepEqual(connections[0],[{address:'8.8.8.8',family:4}]);
  }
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
  assert.equal(connections.length,1);assert.equal(connections[0].addresses[0].address,'93.184.216.34');assert.equal(connections[0].options.rejectUnauthorized,true);assert.equal(connections[0].options.servername,'example.com');assert.equal(connections[0].options.agent,false);
});
test('HTTPS gate rejects HTTP configuration and untrusted forwarding; configured local proxy is explicit',()=>{
  const request=new Request('http://localhost/login',{headers:{'x-forwarded-proto':'https','x-forwarded-host':'observer.example.com'}}),settings={publicOrigin:'https://observer.example.com'};
  assert.throws(()=>requireTenantHttps(request,{publicOrigin:'http://observer.example.com'}),e=>e.status===503);
  assert.throws(()=>requireTenantHttps(request,settings),e=>e.status===403);
  assert.throws(()=>requireTenantHttps(request,{...settings,trustedProxy:true,remoteAddress:'8.8.8.8'}),e=>e.status===403);
  requireTenantHttps(request,{...settings,trustedProxy:true,remoteAddress:'127.0.0.1'});
  requireTenantHttps(new Request('https://observer.example.com/login'),{...settings,tlsVerified:true});
});
test('collector form POST keeps manual redirects and response/body limits in the unified requester',async()=>{
 let connections=0;
 const connect=(_url,options,callback)=>{
  connections++;const request=new EventEmitter();request.destroy=()=>{};request.end=body=>{
   assert.equal(options.method,'POST');assert.equal(body,'name=one');
   const incoming=Readable.from([Buffer.from('large-body')]);incoming.statusCode=302;incoming.headers={location:'https://next.example.com'};queueMicrotask(()=>callback(incoming));
  };return request;
 };
 const fetcher=safeFetcher({lookup,connect});
 const response=await fetcher('https://example.com',{method:'POST',body:'name=one',redirect:'manual'});assert.equal(response.status,302);assert.equal(connections,1);
 await assert.rejects(fetcher('https://example.com',{method:'POST',body:'name=one',maxBytes:4}),e=>e.code==='RESPONSE_TOO_LARGE');
 await assert.rejects(fetcher('https://example.com',{method:'POST',body:'x'.repeat(1_500_001)}),e=>e.code==='SSRF_BLOCKED');assert.equal(connections,2);
});
