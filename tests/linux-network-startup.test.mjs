import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

for(const [initial,expected] of [[250,2000],[4000,4000]])test(`Linux startup preserves family fallback with a ${expected}ms connection attempt floor`,()=>{
 const entry=new URL('../lib/runtime-node.mjs',import.meta.url).href;
 const script=`import {getDefaultAutoSelectFamilyAttemptTimeout,setDefaultAutoSelectFamilyAttemptTimeout,getDefaultAutoSelectFamily} from 'node:net';setDefaultAutoSelectFamilyAttemptTimeout(${initial});const family=getDefaultAutoSelectFamily();await import(${JSON.stringify(entry)});console.log(JSON.stringify({timeout:getDefaultAutoSelectFamilyAttemptTimeout(),sameFamilyMode:family===getDefaultAutoSelectFamily()}));`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',env:{...process.env,DATA_DIR:'outputs/local-network-unit-unused'}});
 assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),{timeout:expected,sameFamilyMode:true});
});
