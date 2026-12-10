import {workerData,parentPort} from 'node:worker_threads';
import {openTenantDatabase} from './database.mjs';
import {sessionContext,validateContext} from './context.mjs';
import {exportBackup,importBackup} from './backup-store.mjs';
const {database,sessionHash,operation,...options}=workerData;
// workerData is never logged, persisted, or placed in a job/status object.
for(const key of Object.keys(workerData))delete workerData[key];
const auth=openTenantDatabase(database,{readOnly:true});
const authorize=()=>validateContext(auth,sessionContext(auth,sessionHash),{platform:true});
try{const run=operation==='export'?exportBackup:importBackup;const result=await run({...options,database,authorize});parentPort.postMessage({ok:true,result});}
catch(error){parentPort.postMessage({ok:false,code:/^[A-Z_]{2,40}$/.test(error.code||'')?error.code:'INVALID_ARCHIVE'});}
finally{options.passphrase=undefined;auth.close();}
