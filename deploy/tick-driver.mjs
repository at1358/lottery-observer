// Per-tenant requests. Critical and deadline channels are reserved so collection
// cannot occupy all slots. Aborting a client wait never cancels a server atomic step.
const pause=(ms,signal)=>new Promise(resolve=>{const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve();},timer=setTimeout(done,ms);signal?.addEventListener('abort',done,{once:true});if(signal?.aborted)done();});
export async function runTickRound(plan,request,{concurrency=3,budgetMs=45000,roundMs=50000,deadlinePollMs=5000,criticalPollMs=15000,clock=()=>performance.now()}={}){
 const ids=plan.tenants.map(t=>t.tenantId),end=clock()+roundMs,stop=new AbortController(),timer=setTimeout(()=>stop.abort(),roundMs),active=new Map(),started=new Set(),nextAt=new Map(),result={failed:plan.maintenance?.failed?1:0,completed:0,deferred:0,first:ids[0]||null};
 const record=value=>{result.failed+=Number(value.failed)||0;result.completed++;};
 async function one(id,phase){try{const value=await request({tenantId:id,phase,...phase==='normal'?{budgetMs:Math.max(1,Math.min(budgetMs,Math.floor(end-clock())))}:{}},{signal:stop.signal,timeout:phase==='deadline'?15000:180000});record(value);return value;}catch{if(stop.signal.aborted)result.deferred++;else result.failed++;return null;}}
 async function deadlines(){for(const id of ids){if(stop.signal.aborted)break;await one(id,'deadline');}}
 try{
  await deadlines();
  const deadlinePump=(async()=>{while(!stop.signal.aborted){await pause(deadlinePollMs,stop.signal);if(!stop.signal.aborted)await deadlines();}})();
  const kick=()=>{if(stop.signal.aborted)return;for(const id of ids){if(active.size>=concurrency)break;if(active.has(id)||(nextAt.get(id)||0)>clock())continue;started.add(id);const work=one(id,'critical').finally(()=>{active.delete(id);nextAt.set(id,clock()+criticalPollMs);kick();});active.set(id,work);}};
  kick();const criticalPump=(async()=>{while(!stop.signal.aborted){await pause(Math.min(1000,criticalPollMs),stop.signal);kick();}})();
  while(started.size<ids.length&&!stop.signal.aborted)await pause(10,stop.signal);
  let index=0;await Promise.all(Array.from({length:Math.min(concurrency,ids.length)},async()=>{while(index<ids.length){const slot=index++;if(stop.signal.aborted||clock()>=end){result.deferred++;continue;}await one(ids[slot],'normal');}}));
  // Normal work is complete. Do not wait on a slow atomic draw for the whole
  // systemd oneshot: server-side leases keep that draw running to completion.
  stop.abort();await Promise.all([deadlinePump,criticalPump,...active.values()]);
 }finally{clearTimeout(timer);stop.abort();}
 return result;
}
