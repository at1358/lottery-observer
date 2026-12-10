import test from 'node:test';import assert from 'node:assert/strict';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './fixtures/tenant-database.mjs';
import {READINESS_KEY,tenancyReady} from '../lib/tenancy/readiness.mjs';
test('readiness fails closed for missing/malformed/partial markers; each of six stages must be explicitly accepted',async()=>{
 const f=await tenantFixture();try{
  const put=value=>f.db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(READINESS_KEY,JSON.stringify(value));
  assert.equal(tenancyReady(f.db),false);for(const value of [null,true,{ready:true},{version:2,stages:{}}]){put(value);assert.equal(tenancyReady(f.db),false);}
  for(let missing=1;missing<=6;missing++){put({version:1,stages:Object.fromEntries([1,2,3,4,5,6].filter(n=>n!==missing).map(n=>[n,'accepted']))});assert.equal(tenancyReady(f.db),false,'missing stage '+missing);}
  acceptAllStagesForIsolatedTest(f.db);assert.equal(tenancyReady(f.db),true);put({version:1,stages:{1:'accepted',2:'accepted',3:'accepted',4:'accepted',5:'accepted',6:'pending'}});assert.equal(tenancyReady(f.db),false);
 }finally{f.close();}
});
