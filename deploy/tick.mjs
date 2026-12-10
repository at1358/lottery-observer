const token=process.env.COLLECTOR_SERVICE_TOKEN;if(!token)throw Error('COLLECTOR_SERVICE_TOKEN is required');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
let tenantFailure=false;
for(let i=0;i<12;i++){
 const response=await fetch(base+'/api/tick',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({scope:'all-tenants'}),signal:AbortSignal.timeout(180000)});
 const result=await response.json();if(!response.ok)throw Error('Collection or draw sync failed; see application logs');
 if(Array.isArray(result.tenants))tenantFailure ||= Number(result.failed)>0;
 else if(result.failed)throw Error('Collection or draw sync failed; see application logs');
 if(!result.remaining)break;
}
if(tenantFailure)throw Error('Some tenants or platform maintenance failed; other tenant queues were drained. See application logs');
