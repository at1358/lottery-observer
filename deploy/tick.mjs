import {runTickRound} from './tick-driver.mjs';
const token=process.env.COLLECTOR_SERVICE_TOKEN;if(!token)throw Error('COLLECTOR_SERVICE_TOKEN is required');
const port=Number(process.env.PORT||3000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid local service port');const base='http://127.0.0.1:'+port;
async function request(body,{signal,timeout=180000}={}){const timed=AbortSignal.timeout(timeout),response=await fetch(base+'/api/tick',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,timed]):timed});if(!response.ok)throw Error('Local scheduled request failed');return response.json();}
let result=await request({scope:'plan'});
if(result.mode==='tenant-plan-v2'){const report=await runTickRound(result,request);console.log(JSON.stringify(report));if(report.failed)throw Error('Some tenant tasks failed; other tenants were still processed. See application logs');}
else for(let i=0;i<12;i++){if(result.failed)throw Error('Collection or draw sync failed; see application logs');if(!result.remaining)break;result=await request({scope:'all-tenants'});}
