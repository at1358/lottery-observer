import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {platformStore} from '../lib/tenancy/platform-store.mjs';
import {sessionContext} from '../lib/tenancy/context.mjs';
test('two concurrent SQLite connections cannot oversubscribe a tenant source quota',async()=>{
  const f=await tenantFixture();try{
    const platform=platformStore(f.db,sessionContext(f.db,f.session('admin','all_read')));
    platform.setTenant('default',{quotas:{max_sources:2}});
    const token=f.session('a'),gate=new SharedArrayBuffer(4),signal=new Int32Array(gate);
    const code=`import {workerData,parentPort} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';
      import {sessionContext} from ${JSON.stringify(new URL('../lib/tenancy/context.mjs',import.meta.url).href)};
      import {tenantStore} from ${JSON.stringify(new URL('../lib/tenancy/store.mjs',import.meta.url).href)};
      const db=new DatabaseSync(workerData.file);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
      const store=tenantStore(db,sessionContext(db,workerData.token)),gate=new Int32Array(workerData.gate);
      parentPort.postMessage('ready');Atomics.wait(gate,0,0);
      try{store.insert('sources',{id:workerData.id,name:workerData.id,kind:'numbers',year:2026,created_at:new Date().toISOString()});parentPort.postMessage(200);}catch(e){parentPort.postMessage(e.status||500);}finally{db.close();}`;
    let ready=0;
    const start=id=>new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(code)),{workerData:{file:f.file,token,gate,id}});
      worker.on('error',reject);worker.on('message',value=>{if(value==='ready'){if(++ready===2){Atomics.store(signal,0,1);Atomics.notify(signal,0);}}else resolve(value);});worker.on('exit',code=>{if(code)reject(Error('Worker failed '+code));});
    });
    const results=await Promise.all([start('concurrent-a'),start('concurrent-b')]);
    assert.deepEqual(results.sort(),[200,409]);assert.equal(f.db.prepare('SELECT count(*) n FROM sources WHERE tenant_id=?').get('default').n,2);
  }finally{f.close();}
});
