import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {spawn} from 'node:child_process';
test('systemd driver drains healthy tenants before reporting failure; legacy failure behavior is unchanged',async()=>{
 for(const mode of ['multi-failed','multi-success','legacy-failed']){
  let calls=0;const server=http.createServer(async(request,response)=>{let body='';for await(const chunk of request)body+=chunk;assert.deepEqual(JSON.parse(body),{scope:'all-tenants'});assert.equal(request.headers.authorization,'Bearer local-driver-test-only');calls++;response.setHeader('Content-Type','application/json');response.end(JSON.stringify({failed:mode.endsWith('failed')&&calls===1?1:0,remaining:calls===1?8:0,...mode.startsWith('multi')?{tenants:[{tenantId:'b'}]}:{}}));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{const child=spawn(process.execPath,['deploy/tick.mjs'],{env:{...process.env,PORT:String(server.address().port),COLLECTOR_SERVICE_TOKEN:'local-driver-test-only'},stdio:['ignore','ignore','pipe']});let error='';child.stderr.on('data',chunk=>{error+=chunk;});const code=await new Promise(resolve=>child.once('exit',resolve));assert.equal(code,mode==='multi-success'?0:1,error);assert.equal(calls,mode==='legacy-failed'?1:2);if(mode==='multi-failed')assert.match(error,/queues were drained/);
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
});
