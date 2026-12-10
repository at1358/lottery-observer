import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
import {safeWebSocket} from '../lib/tenancy/safe-websocket.mjs';
const accept=key=>createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
function peer(){const socket=new EventEmitter();socket.writes=[];socket.write=data=>{socket.writes.push(data);};socket.end=()=>socket.emit('close');socket.destroy=()=>{socket.destroyed=true;socket.emit('close');};return socket;}
function upgrade(options,request,socket,head=Buffer.alloc(0),valid=true){request.emit('upgrade',{statusCode:101,headers:{upgrade:'websocket',connection:'Upgrade','sec-websocket-accept':valid?accept(options.headers['Sec-WebSocket-Key']):'wrong'}},socket,head);}
test('WebSocket validates once, drops pollution, pins IPv4, keeps TLS and handles masked client/text frames',async()=>{
 let resolutions=0;const socket=peer(),connections=[];
 const lookup=async()=>{resolutions++;return resolutions===1?[{address:'2001::c085:4dbf',family:6},{address:'8.8.8.8',family:4}]:[{address:'127.0.0.1',family:4}];};
 const connect=(url,options)=>{const request=new EventEmitter();request.destroy=()=>{};request.end=()=>queueMicrotask(()=>{options.lookup(url.hostname,{all:true},(error,addresses)=>{assert.ifError(error);connections.push(addresses);});options.lookup('other.example.com',{},error=>assert.ok(error));upgrade(options,request,socket);});assert.equal(url.hostname,'feed.example.com');assert.equal(options.servername,'feed.example.com');assert.equal(options.rejectUnauthorized,true);assert.equal(options.agent,false);return request;};
 const ws=await safeWebSocket({lookup,connect})('wss://feed.example.com/live');
 assert.equal(resolutions,1);assert.deepEqual(connections,[[{address:'8.8.8.8',family:4}]]);
 ws.send('am');const client=socket.writes[0];assert.ok(client[1]&0x80);assert.equal(Buffer.from(client.subarray(6).map((v,i)=>v^client[2+i%4])).toString(),'am');
 const message=new Promise(resolve=>ws.addEventListener('message',event=>resolve(event.data),{once:true}));
 socket.emit('data',Buffer.from([0x01,2,0x61,0x62]));socket.emit('data',Buffer.from([0x80,1,0x63]));assert.equal(await message,'abc');ws.close();
});
test('WebSocket rejects private/mapped/6to4/documentation/only-polluted DNS without connecting',async()=>{
 let connections=0;const connect=()=>{connections++;throw Error('must not connect');};
 for(const address of ['10.0.0.1','127.0.0.1','fe80::1','2002::1','::ffff:8.8.8.8','2001:db8::1'])await assert.rejects(safeWebSocket({lookup:async()=>[{address:'8.8.8.8',family:4},{address}],connect})('wss://feed.example.com'),e=>e.code==='SSRF_BLOCKED');
 await assert.rejects(safeWebSocket({lookup:async()=>[{address:'2001::9df0:23',family:6}],connect})('wss://feed.example.com'),e=>e.code==='SSRF_BLOCKED');assert.equal(connections,0);
});
test('WebSocket redirects re-resolve and re-pin; a poisoned/private next hop cannot reuse earlier approval',async()=>{
 for(const bad of [false,true]){
  const connections=[],names=[],socket=peer();
  const lookup=async host=>{names.push(host);return host==='entry.example.com'?[{address:'8.8.8.8',family:4}]:bad?[{address:'8.8.8.8',family:4},{address:'10.0.0.1',family:4}]:[{address:'2001::9df0:23',family:6},{address:'93.184.216.34',family:4}];};
  const connect=(url,options,callback)=>{const request=new EventEmitter();request.destroy=()=>{};request.end=()=>queueMicrotask(()=>{options.lookup(url.hostname,{all:true},(error,addresses)=>{assert.ifError(error);connections.push(addresses);});if(url.hostname==='entry.example.com')callback({statusCode:302,headers:{location:'wss://next.example.com/live'},resume(){}});else upgrade(options,request,socket);});return request;};
  const opened=safeWebSocket({lookup,connect})('wss://entry.example.com/start');
  if(bad){await assert.rejects(opened,e=>e.code==='SSRF_BLOCKED');assert.equal(connections.length,1);}else{const ws=await opened;assert.deepEqual(connections[1],[{address:'93.184.216.34',family:4}]);ws.close();}
  assert.deepEqual(names,['entry.example.com','next.example.com']);
 }
});
test('WebSocket rejects forged handshake and oversized frames and delivers upgrade-head after listeners attach',async()=>{
 for(const valid of [false,true]){
  const socket=peer();
  const connect=(_url,options)=>{const request=new EventEmitter();request.destroy=()=>{};request.end=()=>queueMicrotask(()=>upgrade(options,request,socket,Buffer.from([0x81,2,0x6f,0x6b]),valid));return request;};
  const opened=safeWebSocket({lookup:async()=>[{address:'8.8.8.8',family:4}],connect})('wss://feed.example.com',{maxBytes:8});
  if(!valid){await assert.rejects(opened,/握手无效/);assert.equal(socket.destroyed,true);continue;}
  const ws=await opened;assert.equal(await new Promise(resolve=>ws.addEventListener('message',e=>resolve(e.data),{once:true})),'ok');
  let errors=0;ws.addEventListener('error',()=>errors++);socket.emit('data',Buffer.from([0x81,126,0,100]));assert.equal(socket.destroyed,true);assert.equal(errors,1);
 }
});
