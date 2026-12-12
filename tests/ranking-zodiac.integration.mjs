import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './fixtures/tenant-database.mjs';
import {hostFetch as fetch} from './fixtures/host-fetch.mjs';
import {ZODIACS} from '../lib/number-reference.mjs';
import {PRIVATE_TABLES} from '../lib/tenancy/tables.mjs';

const base='http://127.0.0.1:5298',hostname='ranking-test.example',cookies={};let f,server,stderr='',planA,planB;
const put=(tenant,key,value)=>f.db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(tenant,key,JSON.stringify(value));
const hash=()=>{const value=createHash('sha256');for(const table of PRIVATE_TABLES)value.update(JSON.stringify(f.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));return value.digest('hex');};
async function api(user,route,body,headers={}){
 const r=await fetch(base+'/api/'+route,{method:body===undefined?'GET':'POST',headers:{host:hostname,'x-forwarded-host':hostname,'x-forwarded-proto':'https',cookie:cookies[user]||'','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:r.status,value:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function denied(user,route,body,headers){const before=hash(),r=await api(user,route,body,headers);assert.ok([403,404].includes(r.status),JSON.stringify(r));assert.equal(hash(),before);}
before(async()=>{
 f=await tenantFixture();acceptAllStagesForIsolatedTest(f.db);
 f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now')");
 for(const [id,name,tenant,overrides] of [['b-admin','ranking_b','b',{}],['deny-ranking','deny_ranking','default',{'ranking.view':'deny'}]])f.db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id,permission_overrides) VALUES(?,?,?,?,?,1,?,?,?,?,?)').run(id,name,name,f.hash,'admin','now','tenant',tenant,'builtin:admin',JSON.stringify(overrides));
 f.db.exec("DELETE FROM settings WHERE tenant_id='default' AND key LIKE 'customMaterial%'; DELETE FROM draws WHERE tenant_id='default'");
 for(const tenant of ['default','b']){
  for(let i=1;i<=60;i++)f.db.prepare('INSERT INTO draws(tenant_id,id,year,issue,number,zodiac,provenance,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(tenant,randomUUID(),2026,String(i).padStart(3,'0'),i%49+1,ZODIACS[(i+(tenant==='b'?3:0))%12],'local-fixture','now');
  for(let column=1;column<=6;column++){
   const id=randomUUID(),rows=Array.from({length:60},(_,n)=>{const issue=n+1,killZodiac=ZODIACS[(column*3+issue*(column+1))%12];return {year:2026,issue:String(issue).padStart(3,'0'),killZodiac,killNumbers:[1,13,25,37],status:killZodiac===ZODIACS[issue%12]?'loss':'win'};});
   put(tenant,'customMaterialPlan:'+id,{id,name:tenant+' n−'+column,year:2026,lag:column});put(tenant,'customMaterialRows:'+id,{rows,stats:null});
  }
 }
 server=spawn(process.execPath,[process.env.QA_SERVER_ENTRY||'dist-linux/server.js'],{cwd:path.resolve('.'),env:{...process.env,HOST:'127.0.0.1',PORT:'5298',DATA_DIR:f.directory,MIGRATIONS_DIR:path.resolve('drizzle'),TENANCY_BACKEND_ENABLED:'1',TENANCY_PUBLIC_ORIGIN:'https://'+hostname,TENANCY_TRUST_PROXY:'1',COLLECTOR_SERVICE_TOKEN:'local-ranking-service-only'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',()=>{});server.stderr.on('data',v=>{stderr+=v;});
 let ready=false,lastResponse;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error(stderr);try{const r=await api('anonymous','auth/login',{});lastResponse=r;if([400,401].includes(r.status)){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,250));}assert.ok(ready,stderr+' '+JSON.stringify(lastResponse));
 for(const [user,username] of [['a','tenantadmin'],['b','ranking_b'],['viewer','viewer'],['deny','deny_ranking']]){const r=await api(user,'auth/login',{username,password:f.password});assert.equal(r.status,200,JSON.stringify(r.value));cookies[user]=r.cookie;}
});
after(async()=>{if(server){server.kill();await new Promise(resolve=>{if(server.exitCode!==null)return resolve();server.once('exit',resolve);});}f?.close();});

test('create/update/delete statistics, historical counts, pagination and filters leave original business data intact',async()=>{
 const original=()=>JSON.stringify({settings:f.db.prepare("SELECT * FROM settings WHERE key<>'rankingZodiacPlans' ORDER BY tenant_id,key").all(),draws:f.db.prepare('SELECT * FROM draws ORDER BY tenant_id,id').all()});const before=original();
 let r=await api('a','ranking/zodiacs');assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.result,null);
 r=await api('a','ranking/zodiacs/save',{name:'杀3肖',year:2026,count:3,revision:r.value.revision});assert.equal(r.status,200,JSON.stringify(r.value));planA=r.value.id;
 let state=(await api('a','ranking/zodiacs?plan='+planA)).value;assert.equal(state.result.stats.total,60);assert.equal(state.result.stats.settled,59);assert.equal(state.result.count,60);assert.equal(state.result.rows.length,25);assert.equal(state.result.rows[0].issue,'060');assert.ok(state.result.rows.every(row=>row.selected.every(item=>item.name.startsWith('default'))));assert.equal(state.result.plan.position,'bottom');
 r=await api('a','ranking/zodiacs?plan='+planA+'&page=3');assert.equal(r.value.result.rows.length,10);assert.equal(r.value.result.page,3);
 r=await api('a','ranking/zodiacs?plan='+planA+'&status=loss');assert.equal(r.value.result.count,state.result.stats.loss);assert.equal(r.value.result.stats.settled,59);assert.ok(r.value.result.rows.every(row=>row.status==='loss'));
 await denied('b','ranking/zodiacs?plan='+planA);
 r=await api('a','ranking/zodiacs/save',{id:planA,name:'头部4栏',year:2026,count:4,position:'top',revision:state.revision});assert.equal(r.status,200);state=(await api('a','ranking/zodiacs?plan='+planA)).value;assert.equal(state.result.plan.count,4);assert.equal(state.result.plan.position,'top');assert.ok(state.result.rows.every(row=>row.selected.every((item,i)=>item.rank===i+1)));
 r=await api('a','ranking/zodiacs/save',{name:'bad position',year:2026,count:2,position:'head',revision:state.revision});assert.equal(r.status,400);assert.equal((await api('a','ranking/zodiacs')).value.revision,state.revision);
 const stale=await api('a','ranking/zodiacs/save',{id:planA,name:'stale',year:2026,count:2,revision:''});assert.equal(stale.status,409);
 const empty=(await api('b','ranking/zodiacs')).value;r=await api('b','ranking/zodiacs/save',{name:'B only',year:2026,count:2,revision:empty.revision});assert.equal(r.status,200);planB=r.value.id;
 const revision=(await api('a','ranking/zodiacs')).value.revision;
 const concurrent=await Promise.all(['并发方案A','并发方案B'].map(name=>api('a','ranking/zodiacs/save',{id:planA,name,year:2026,count:4,revision})));assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 state=(await api('a','ranking/zodiacs?plan='+planA)).value;assert.equal(state.result.plan.position,'top');assert.equal(state.plans.find(p=>p.id===planA).position,'top');
 assert.equal(original(),before);
});
test('cross-tenant IDs and forged tenant fields/headers cannot access or alter plans',async()=>{
 const b=(await api('b','ranking/zodiacs')).value;
 assert.ok(b.result.rows.every(row=>row.selected.every(item=>item.name.startsWith('b '))));
 assert.equal(b.result.rows[0].actualZodiac,'兔');assert.equal((await api('a','ranking/zodiacs')).value.result.rows[0].actualZodiac,'鼠');
 await denied('b','ranking/zodiacs?plan='+planA);
 for(const route of ['save','delete'])await denied('b','ranking/zodiacs/'+route,{id:planA,name:'forged',year:2026,count:3,revision:b.revision});
 await denied('b','ranking/zodiacs?tenant_id=default');
 await denied('b','ranking/zodiacs',undefined,{'x-tenant-id':'default'});
 await denied('b','ranking/zodiacs/save',{name:'forged',year:2026,count:3,revision:b.revision,extra:{tenant_id:'default'}});
});
test('viewer reads statistics but cannot mutate; denied ranking menu rejects API and direct page',async()=>{
 assert.equal((await api('viewer','ranking/zodiacs?plan='+planA)).status,200);
 for(const route of ['save','delete'])await denied('viewer','ranking/zodiacs/'+route,{id:planA,name:'forged',year:2026,count:3,revision:''});
 await denied('deny','ranking/zodiacs');await denied('deny','state?view=ranking-zodiacs');
 const response=await fetch(base+'/?view=ranking-zodiacs',{headers:{host:hostname,'x-forwarded-host':hostname,'x-forwarded-proto':'https',cookie:cookies.deny}});assert.equal(response.status,404);
 for(const url of ['/?view=ranking-zodiacs','/m?view=ranking-zodiacs']){const response=await fetch(base+url,{headers:{host:hostname,'x-forwarded-host':hostname,'x-forwarded-proto':'https',cookie:cookies.a}});assert.equal(response.status,200);assert.match(await response.text(),/杀肖组合统计/);}
});
test('draw correction refreshes results on read, repeated GET never writes, and deleting stats preserves materials',async()=>{
 const first=(await api('a','ranking/zodiacs?plan='+planA)).value,result=first.result.rows.find(row=>row.ready);assert.ok(result);
 const actual=result.killZodiacs[0];f.db.prepare('UPDATE draws SET zodiac=? WHERE tenant_id=? AND year=? AND issue=?').run(actual,'default',2026,result.issue);
 const before=hash(),after=(await api('a','ranking/zodiacs?plan='+planA)).value;assert.equal(after.result.rows.find(row=>row.issue===result.issue).status,'loss');assert.equal(hash(),before);
 const otherBefore=f.db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get('b','rankingZodiacPlans').value;
 assert.equal((await api('a','ranking/zodiacs/delete',{id:planA,revision:after.revision})).status,200);
 await denied('a','ranking/zodiacs?plan='+planA);assert.equal((await api('a','ranking/zodiacs')).value.plans.length,0);
 assert.equal(f.db.prepare("SELECT COUNT(*) n FROM settings WHERE tenant_id='default' AND key LIKE 'customMaterialPlan:%'").get().n,6);
 assert.equal(f.db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get('b','rankingZodiacPlans').value,otherBefore);
 assert.equal((await api('b','ranking/zodiacs?plan='+planB)).status,200);assert.equal(f.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
