import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {spawn} from 'node:child_process';
import {runTickRound} from '../deploy/tick-driver.mjs';
test('systemd driver uses per-tenant requests and completes healthy tenants despite another failure; legacy remains supported',async()=>{
 for(const mode of ['multi-failed','multi-success','legacy-failed']){
  const calls=[];const server=http.createServer(async(request,response)=>{let body='';for await(const chunk of request)body+=chunk;const value=JSON.parse(body);calls.push(value);assert.equal(request.headers.authorization,'Bearer local-driver-test-only');response.setHeader('Content-Type','application/json');response.end(JSON.stringify(value.scope==='plan'&&mode!=='legacy-failed'?{mode:'tenant-plan-v2',tenants:[{tenantId:'a'},{tenantId:'b'}]}:{failed:mode.endsWith('failed')&&(value.tenantId==='a'||mode==='legacy-failed')?1:0,remaining:0}));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{const child=spawn(process.execPath,['deploy/tick.mjs'],{env:{...process.env,PORT:String(server.address().port),COLLECTOR_SERVICE_TOKEN:'local-driver-test-only'},stdio:['ignore','ignore','pipe']});let error='';child.stderr.on('data',chunk=>{error+=chunk;});const code=await new Promise(resolve=>child.once('exit',resolve));assert.equal(code,mode==='multi-success'?0:1,error);assert.deepEqual(calls[0],{scope:'plan'});if(mode==='legacy-failed')assert.equal(calls.length,1);else for(const tenantId of ['a','b'])for(const phase of ['deadline','critical','normal'])assert.ok(calls.some(c=>c.tenantId===tenantId&&c.phase===phase));
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
});
test('reserved urgent channels service five tenants through 21:35 and 21:38 while one tenant hangs; atomic work is not aborted',async()=>{
 const start=performance.now(),events=[],active={deadline:0,critical:0,normal:0},max={...active},ids=['a','b','c','d','e'];let releaseAtomic;const atomic=new Promise(resolve=>{releaseAtomic=resolve;});
 const request=async(body,{signal})=>{
  const {tenantId:id,phase}=body;active[phase]++;max[phase]=Math.max(max[phase],active[phase]);const elapsed=performance.now()-start;events.push({id,phase,elapsed});
  try{
   if(id==='a'&&phase==='critical'){
    void atomic.then(()=>events.push({id,phase:'atomic-completed'}));
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));throw Error('client stopped waiting');
   }
   if(id==='a'&&phase==='normal'){await new Promise(resolve=>setTimeout(resolve,450));return {failed:0,remaining:3,yielded:true};}
   return {failed:0,remaining:0};
  }finally{active[phase]--;}
 };
 const result=await runTickRound({tenants:ids.map(tenantId=>({tenantId}))},request,{budgetMs:450,roundMs:600,deadlinePollMs:15,criticalPollMs:20});
 for(const id of ids.slice(1)){
  assert.ok(events.some(e=>e.id===id&&e.phase==='deadline'&&e.elapsed>=100&&e.elapsed<190),'21:35 cutoff was not blocked: '+id);
  assert.ok(events.some(e=>e.id===id&&e.phase==='critical'&&e.elapsed>=250&&e.elapsed<390),'21:38 sync within scaled two-minute window: '+id);
 }
 assert.ok(events.filter(e=>e.phase==='normal').every(e=>new Set(events.filter(p=>p.phase==='critical'&&p.elapsed<=e.elapsed).map(p=>p.id)).size===5),'every tenant gets a critical request before collection');
 assert.ok(max.normal<=3&&max.critical<=3&&max.deadline<=1);assert.equal(result.failed,0);assert.ok(result.deferred>=1);
 assert.ok(!events.some(e=>e.phase==='atomic-completed'));releaseAtomic();await atomic;await new Promise(resolve=>setImmediate(resolve));assert.ok(events.some(e=>e.phase==='atomic-completed'));
});
