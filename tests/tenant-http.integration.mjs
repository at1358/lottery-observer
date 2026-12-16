import {hostFetch as fetch} from './fixtures/host-fetch.mjs';
import {formulaSamples,parseCsv} from './fixtures/csv.mjs';
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {tenantFixture,acceptAllStagesForIsolatedTest} from './fixtures/tenant-database.mjs';
import {ROLE_TEMPLATES,effectivePermissions} from '../lib/tenancy/permissions.mjs';
import {STATE_FIELDS,stateFields} from '../lib/tenancy/state-fields.mjs';
import {GET_POLICY,POST_POLICY,OPERATION_POLICY,PLATFORM_POLICY} from '../lib/tenancy/route-policy.mjs';
import {registeredSetting} from '../lib/tenancy/settings-registry.mjs';
import {PRIVATE_TABLES} from '../lib/tenancy/tables.mjs';

let fixture,server,cookies={},serverError='';
const base='http://127.0.0.1:5294',origin='https://observer-tenant-test.example';
const ids={comboA:randomUUID(),quickA:randomUUID(),comboB:randomUUID(),quickB:randomUUID(),customA:randomUUID(),simulationA:randomUUID(),alertA:randomUUID()};
const json=(tenant,key,value)=>fixture.db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value').run(tenant,key,JSON.stringify(value));
function businessHash(){const hash=createHash('sha256');for(const table of [...PRIVATE_TABLES,'app_users'])hash.update(JSON.stringify(fixture.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));return hash.digest('hex');}
async function request(method,path,body,user='b',extra={}){
 const response=await fetch(base+'/api/'+path,{method,headers:{'x-forwarded-proto':'https','x-forwarded-host':'observer-tenant-test.example',host:'observer-tenant-test.example',...(cookies[user]?{cookie:cookies[user]}:{}),...(body?{'Content-Type':'application/json'}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});
 const text=await response.text();let value;try{value=JSON.parse(text);}catch{value=text;}
 return {response,value,text,status:response.status};
}
async function deniedCase(method,path,body,user='b',headers){const before=businessHash(),r=await request(method,path,body,user,headers);assert.ok([403,404].includes(r.status),`${method} ${path}: ${r.status} ${r.text.slice(0,200)}`);assert.equal(businessHash(),before,method+' '+path+' changed business data');return r;}
before(async()=>{
 fixture=await tenantFixture();
 fixture.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','租户B','active','now','now')");
 fixture.db.prepare('INSERT INTO role_templates(id,name,permissions_json,created_at) VALUES(?,?,?,?)').run('empty-template','无业务权限','[]','now');
 fixture.db.prepare('INSERT INTO role_templates(id,name,permissions_json,created_at) VALUES(?,?,?,?)').run('quick-template','仅快速计算',JSON.stringify(['quick.view','quick.create','quick.edit','quick.run']),'now');
 for(const [id,username,template] of [['b-admin','tenant_b','builtin:admin'],['b-empty','empty_b','empty-template'],['b-quick','quick_b','quick-template'],['b-review','review_b','builtin:admin']])fixture.db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id,permission_overrides) VALUES(?,?,?,?,?,1,?,?,?,?,?)').run(id,username,id,fixture.hash,'admin','now','tenant','b',template,'{}');
 fixture.db.prepare('INSERT INTO sources(tenant_id,id,name,kind,year,url,created_at) VALUES(?,?,?,?,?,?,?)').run('b','source-b','B-source','号码',2026,'https://example.com','now');
 fixture.db.prepare('INSERT INTO folders(tenant_id,id,name,created_at) VALUES(?,?,?,?)').run('b','folder-b','B-folder','now');
 for(const [id,workspace] of [[ids.comboA,undefined],[ids.quickA,'quick']])json('default','combinationPlan:'+id,{id,name:'A-secret',year:2026,workspace,steps:[],calculation:{enabled:false},push:{enabled:false}});
 json('b','combinationPlan:'+ids.comboB,{id:ids.comboB,name:'B-combo',year:2026,steps:[],calculation:{enabled:false},push:{enabled:false}});
 json('b','combinationPlan:'+ids.quickB,{id:ids.quickB,revision:'quick-b-revision',workspace:'quick',name:'B-quick',year:2026,steps:[],calculation:{enabled:false},push:{enabled:false}});
 for(const [type,id] of [['customMaterial',ids.customA],['simulation',ids.simulationA],['sourceAlert',ids.alertA]])json('default',type+'Plan:'+id,{id,name:'A-secret',year:2026});
 json('default','sourceAlertRule:'+ids.alertA,{id:ids.alertA,name:'A-secret',sourceId:'source-a'});
 server=spawn(process.execPath,['dist-linux/server.js'],{cwd:path.resolve('.'),env:{...process.env,HOST:'127.0.0.1',PORT:'5294',DATA_DIR:fixture.directory,MIGRATIONS_DIR:path.resolve('drizzle'),TENANCY_BACKEND_ENABLED:'1',TENANCY_PUBLIC_ORIGIN:origin,TENANCY_TRUST_PROXY:'1',COLLECTOR_SERVICE_TOKEN:'local-integration-machine-only'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',()=>{});server.stderr.on('data',chunk=>{serverError+=chunk;});
 let ready=false;for(let i=0;i<80;i++){
  if(server.exitCode!==null)throw Error('Isolated server exited: '+serverError.slice(-2000));
  try{const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-proto':'https','x-forwarded-host':'observer-tenant-test.example',host:'observer-tenant-test.example'},body:'{}'});if([401,403,503].includes(r.status)){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 if(!ready)throw Error('Isolated server not ready: '+serverError.slice(-2000));
 assert.equal((await fetch(base+'/')).status,503,'HTML routes must not bypass the release gate');
 assert.equal((await request('POST','auth/login',{username:'admin',password:fixture.password},'anonymous')).status,503,'production build must reject env flag without readiness');
 fixture.db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?)').run('tenancyReleaseReadiness',JSON.stringify({version:1,stages:{1:'accepted',2:'accepted'}}));
 assert.equal((await request('POST','auth/login',{username:'admin',password:fixture.password},'anonymous')).status,503,'partial acceptance is not release readiness');
 acceptAllStagesForIsolatedTest(fixture.db);
 for(const [user,username] of [['b','tenant_b'],['empty','empty_b'],['quick','quick_b'],['review','review_b'],['a','tenantadmin'],['platform','admin']]){
  const r=await request('POST','auth/login',{username,password:fixture.password},'anonymous');assert.equal(r.status,200,r.text.slice(0,300));cookies[user]=r.response.headers.get('set-cookie').split(';')[0];
 }
});
after(async()=>{if(server){server.kill();await new Promise(resolve=>{if(server.exitCode!==null)return resolve();server.once('exit',resolve);});}fixture?.close();});

for(const path of Object.keys(GET_POLICY))test('HTTP-GET-'+path,async()=>{await deniedCase('GET',path,undefined,'empty');});
for(const path of Object.keys(POST_POLICY))test('HTTP-POST-'+path,async()=>{
 if(path==='auth/login'){const r=await request('POST',path,{username:'does-not-exist',password:'invalid-local-password'},'anonymous');assert.equal(r.status,401);return;}
 if(path==='auth/bootstrap'){await deniedCase('POST',path,{},'anonymous');return;}
 if(path==='auth/logout'){const before=businessHash(),r=await request('POST',path,{},'anonymous');assert.equal(r.status,200);assert.equal(businessHash(),before);return;}
 await deniedCase('POST',path,path==='account/password'?{id:'admin'}:{},'empty');
});
for(const operation of Object.keys(OPERATION_POLICY))test('HTTP-OP-'+operation,async()=>{await deniedCase('POST','service',{operation},'b');});
for(const key of Object.keys(PLATFORM_POLICY))test('HTTP-PLATFORM-'+key,async()=>{
 const split=key.indexOf(' '),method=key.slice(0,split),path=key.slice(split+1),before=fixture.db.prepare('SELECT COUNT(*) AS n FROM platform_audit_logs').get().n;
 await deniedCase(method,path,method==='POST'?{}:undefined,'b');
 assert.ok(fixture.db.prepare('SELECT COUNT(*) AS n FROM platform_audit_logs').get().n>before,'platform denial must be audited');
});
test('HTTP-FORGERY nested tenant, query, headers, roles and workspace cannot override server context',async()=>{
 await deniedCase('GET','state?view=sources&tenant_id=default');
 await deniedCase('GET','state?view=sources',undefined,'b',{'x-tenant-id':'default'});
 await deniedCase('GET','state?view=sources',undefined,'b',{'x-user-id':'admin','x-role':'platform_admin'});
 for(const payload of [{tenantId:'default'},{nested:{tenant_id:'default'}},{nested:[{user_kind:'platform_admin'}]},{permission_overrides:{'users.edit':'allow'}},{role:'admin'}])await deniedCase('POST','folders/save',{name:'forged',...payload});
 await deniedCase('POST','combinations/save',{id:ids.comboB,workspace:'quick'});
 await deniedCase('POST','combinations/preview',{steps:[{sourceId:'source-a',workspace:'quick'}]});
});
test('HTTP-WORKSPACE quick-only users cannot read/run normal plans or move a quick plan by omitting workspace',async()=>{
 const r=await request('GET','combinations?workspace=quick',undefined,'quick');assert.equal(r.status,200,r.text.slice(0,200));assert.deepEqual(r.value.plans.map(p=>p.id),[ids.quickB]);assert.deepEqual(r.value.sources,[]);
 await deniedCase('GET','combinations?workspace=quick&plan='+ids.comboB,undefined,'quick');
 await deniedCase('POST','combinations/calculate',{id:ids.comboB,workspace:'quick'},'quick');
 await deniedCase('POST','combinations/save',{id:ids.quickB,revision:'quick-b-revision',name:'forged-normal',year:2026,baseMode:'manual',baseNumbers:[17,18],steps:[],targetMode:'fixed',fixedIssue:'303',calculation:{enabled:false},push:{enabled:false}},'quick');
});
test('HTTP-ISOLATION cross-tenant lists/details/batches/restore/snapshot/CSV/setting IDs leave all business hashes unchanged',async()=>{
 for(const route of ['state?view=archive&source=source-a','history?id=p-a','snapshot?source=source-a','source-definition?source=source-a','combinations?plan='+ids.comboA,'simulations/candidates?combination='+ids.comboA,'state?view=sources&format=csv&source=source-a'])await deniedCase('GET',route);
 for(const [route,body] of [
  ['sources/delete',{ids:['source-b','source-a']}],['sources/schedule',{ids:['source-b','source-a']}],['sources/crawl',{ids:['source-b','source-a']}],
  ['records/delete',{ids:['p-a']}],['records/delete',{ids:['failed:period-a']}],['trash/restore',{id:'trash-a'}],['trash/purge',{ids:['trash-a']}],
  ['folders/move',{type:'source',ids:['source-b'],parent_id:'kind:36码'}],['folders/reorder',{type:'source',ids:['source-b','source-a']}],
  ['source',{id:'source-a'}],['crawl',{id:'source-a'}],['revise',{id:'p-a'}],['combinations/save',{baseMode:'source',baseSourceId:'source-a'}],
  ['combinations/save',{baseMode:'custom',baseCustomMaterialId:ids.customA}],['simulations/save',{combinationId:ids.comboA}],
  ['source-alerts/send',{id:ids.alertA}],['custom-materials/recheck',{id:ids.customA}],['simulations/recalculate',{id:ids.simulationA}],
  ['ranking/selection',{keys:['collected:source-a']}],['settings',{key:'scheduler',value:{}}],['settings',{key:'combinationRuntime:'+ids.comboA,value:{}}],
 ])await deniedCase('POST',route,body);
});
test('HTTP-AUTHORITY full tenant business admin cannot manage users, permissions, tenants, audit or reset others',async()=>{
 for(const [method,path,body] of [['GET','users'],['POST','users/create',{username:'evil',role:'admin',tenantId:'b'}],['POST','users/update',{id:'b-admin',role:'admin'}],['POST','account/password',{id:'admin',password:fixture.password}],['POST','platform/templates/save',{id:'builtin:admin',permissions:['users.edit']}]] )await deniedCase(method,path,body);
});
test('HTTP-POSITIVE own reads are scoped; superadmin read-only is enforced until password confirmation',async()=>{
 const r=await request('GET','state?view=sources');assert.equal(r.status,200,r.text.slice(0,200));assert.deepEqual(r.value.sources.map(s=>s.id),['source-b']);assert.ok(!r.text.includes('A-secret'));
 const before=fixture.db.prepare("SELECT COUNT(*) AS n FROM platform_audit_logs WHERE action='api-platform-read'").get().n;
 for(const route of ['users','platform/users','platform/tenants','platform/permissions'])assert.equal((await request('GET',route,undefined,'platform')).status,200);
 assert.equal(fixture.db.prepare("SELECT COUNT(*) AS n FROM platform_audit_logs WHERE action='api-platform-read'").get().n-before,4);
 let result=await request('POST','platform/switch',{tenantId:'default'},'platform');assert.equal(result.status,200,result.text);
 await deniedCase('POST','folders/save',{name:'read-only-attempt'},'platform');
 result=await request('POST','platform/confirm-write',{password:fixture.password},'platform');assert.equal(result.status,200,result.text.slice(0,200));
 result=await request('POST','folders/save',{name:'platform-confirmed'},'platform');assert.equal(result.status,200,result.text.slice(0,200));
 assert.ok(fixture.db.prepare("SELECT id FROM folders WHERE tenant_id='default' AND name='platform-confirmed'").get());
 assert.ok(fixture.db.prepare("SELECT id FROM platform_audit_logs WHERE action='api-write' AND target_tenant_id='default'").get());
});
test('HTTP-HTTPS both platform and tenant login reject cleartext and mismatched forwarded identity',async()=>{
 for(const username of ['admin','tenant_b']){
  const before=businessHash();
  const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-proto':'https','x-forwarded-host':'attacker.example'},body:JSON.stringify({username,password:fixture.password})});
  assert.equal(r.status,403);assert.equal(businessHash(),before);
  const plain=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:fixture.password})});assert.equal(plain.status,403);
 }
 const r=await request('POST','folders/save',{name:'allowed-origin'},'b',{origin});assert.equal(r.status,200,r.text.slice(0,200));
 await deniedCase('POST','folders/save',{name:'wrong-origin'},'b',{origin:'https://attacker.example'});
});
test('HTTP-SERVICE verified machine token is tenant-specific; foreign IDs and absent tenant are rejected',async()=>{
 const headers={authorization:'Bearer local-integration-machine-only'};
 await deniedCase('POST','service',{operation:'readStatus'},'anonymous',headers);
 for(const [operation,extra] of [['readStatus',{query:{view:'archive',source:'source-a'}}],['crawlSource',{id:'source-a'}],['configureSource',{id:'source-a',value:{name:'forged'}}],['combinationHistory',{id:ids.comboA}],['refreshSimulation',{id:ids.simulationA}],['recheck',{source:'source-a'}]])await deniedCase('POST','service',{tenantId:'b',operation,...extra},'anonymous',headers);
 const r=await request('POST','service',{tenantId:'b',operation:'readStatus',query:{view:'sources'}},'anonymous',headers);assert.equal(r.status,200,r.text.slice(0,200));assert.deepEqual(r.value.sources.map(s=>s.id),['source-b']);
});
test('HTTP-POSITIVE tenant-owned ingest, draw review, recursive directory, tombstones and restore preserve isolation',async()=>{
 const aHash=createHash('sha256').update(JSON.stringify(fixture.db.prepare("SELECT * FROM predictions WHERE tenant_id='default'").all())).digest('hex');
 const api=async(path,body)=>{const r=await request('POST',path,body);assert.equal(r.status,200,path+': '+r.text.slice(0,350));return r.value;};
 const root=await api('folders/save',{name:'B-root'}),child=await api('folders/save',{name:'B-child',parent_id:root.id});
 const source=await api('source',{name:'B-尾数',url:'',kind:'尾数',year:2026,selector:'auto',interval:120,enabled:false,schedule_mode:'interval',folder_id:child.id});
 await api('crawl',{id:source.id,text:'303期尾数【7尾】\n304期尾数【2尾】'});
 await api('draw',{year:2026,issue:'303',number:17,zodiac:'虎',drawnAt:'2026-10-30T21:35:00+08:00'});
 let state=await request('GET','state?view=archive&source='+source.id);assert.equal(state.status,200,state.text.slice(0,200));assert.equal(state.value.count,2);assert.equal(state.value.stats.win,1);
 const first=state.value.rows.find(row=>row.issue==='303'),deleted=await api('records/delete',{ids:[first.id]});await api('trash/restore',{id:deleted.batch});
 const moved=await api('folders/move',{type:'source',ids:[source.id],parent_id:root.id});assert.equal(moved.moved,true);
 const removed=await api('folders/delete',{id:root.id});await api('trash/restore',{id:removed.batch});
 state=await request('GET','state?view=archive&source='+source.id);assert.equal(state.status,200,state.text.slice(0,200));assert.equal(state.value.count,2);
 const csv=await request('GET','state?view=archive&format=csv&source='+source.id);assert.equal(csv.status,200,csv.text.slice(0,200));assert.ok(csv.response.headers.get('content-type').includes('text/csv'));assert.ok(csv.text.includes('303'));
 assert.equal(createHash('sha256').update(JSON.stringify(fixture.db.prepare("SELECT * FROM predictions WHERE tenant_id='default'").all())).digest('hex'),aHash);
});
test('HTTP-POSITIVE cost and combinations calculate from this tenant only and new-tenant schedules stay disabled',async()=>{
 const api=async(path,body)=>{const r=await request('POST',path,body);assert.equal(r.status,200,path+': '+r.text.slice(0,350));return r.value;};
 const config=await api('cost-ledger/settings',{initialCapital:'2000',defaultOdds:'47',revision:null});assert.equal(config.config.initialCapital,'2000.00');
 await api('cost-ledger/entry',{year:2026,issue:'303',numbers:'17 18各10',odds:'47'});
 let r=await request('GET','cost-ledger');assert.equal(r.status,200,r.text.slice(0,200));assert.equal(r.value.stats.balanceCents,245000);
 const combo=await api('combinations/save',{name:'B-manual',year:2026,baseMode:'manual',baseNumbers:[17,18],steps:[],targetMode:'fixed',fixedIssue:'303',calculation:{enabled:false,refreshSources:false},push:{enabled:false}});
 const result=await api('combinations/calculate',{id:combo.plan.id,issue:'303'});assert.ok(result);
 r=await request('GET','combinations?plan='+combo.plan.id);assert.equal(r.status,200,r.text.slice(0,250));assert.equal(r.value.report.overall.computed,1);
 r=await request('GET','state?view=draws');assert.equal(r.status,200);assert.equal(r.value.historySource.enabled,false);assert.equal(r.value.historySource.url,undefined);assert.equal(r.value.drawSchedule.enabled,false);
});
test('HTTP-SCORE15 51 conditions and stored scoring results are tenant private',async()=>{
 assert.ok(PRIVATE_TABLES.includes('settings'));
 const steps=Array.from({length:51},(_,i)=>({type:'manual',mode:'include',kind:'号码',values:String(i%49+1)}));
 const r=await request('POST','combinations/save',{name:'B-score15',year:2026,baseMode:'all',steps,algorithm:'score15',scoring:{version:1,minimumSources:3,missingPolicy:'available'},targetMode:'fixed',fixedIssue:'303',calculation:{enabled:false,refreshSources:false},push:{enabled:false}});
 assert.equal(r.status,200,r.text.slice(0,200));const id=r.value.plan.id;
 const stored=await request('GET','combinations?plan='+id);assert.equal(stored.status,200);
 assert.equal(stored.value.plans.find(p=>p.id===id).steps.length,51);
 const computed=await request('POST','combinations/calculate',{id,issue:'303'});
 assert.equal(computed.status,200,computed.text.slice(0,200));assert.equal(computed.value.result.status,'complete');
 assert.equal(new Set(computed.value.result.numbers).size,15);assert.equal(computed.value.result.scoreDetails.length,49);
 const rows=fixture.db.prepare("SELECT tenant_id,key FROM settings WHERE key LIKE ?").all('combination%:'+id+'%');
 for(const prefix of ['combinationPlan:','combinationRuntime:','combinationResult:'])assert.ok(rows.some(r=>r.key.startsWith(prefix)),prefix);
 for(const row of rows){assert.equal(row.tenant_id,'b');assert.ok(registeredSetting(row.key));}
 await deniedCase('GET','combinations?plan='+id,undefined,'a');
 await deniedCase('POST','combinations/calculate',{id,issue:'303'},'a');
 await deniedCase('GET','combinations?plan='+ids.comboA);
 await deniedCase('POST','combinations/calculate',{id:ids.comboA,issue:'303'});
});
test('HTTP-MENU hidden desktop/mobile routes and foreign detail pages are 404, not just hidden buttons',async()=>{
 for(const [path,user] of [['/?view=sources','empty'],['/m?view=users','b'],['/materials/source-a','b'],['/m/materials/source-a','b'],['/self-materials/'+ids.customA,'b']]){
  const r=await fetch(base+path,{headers:{cookie:cookies[user],'x-forwarded-proto':'https','x-forwarded-host':'observer-tenant-test.example',host:'observer-tenant-test.example'}});assert.equal(r.status,404,path);await r.text();
 }
});
test('HTTP-REVIEW original module permissions protect recycle restore/purge including mixed selections and quick workspace',async()=>{
 const entries=[['sources','sources',{}],['folder','directory',{}],['records','materials',{}],['simulation','simulation',{id:ids.simulationA}],['combination','combinations',{id:ids.comboB}],['combination','quick',{id:ids.quickB}]];
 for(const [type,menu,payload] of entries)fixture.db.prepare('INSERT INTO trash(tenant_id,id,type,name,count,payload,created_at) VALUES(?,?,?,?,1,?,?)').run('b','review-'+menu,type,'review',JSON.stringify(payload),'now');
 const override=point=>fixture.db.prepare('UPDATE app_users SET permission_overrides=? WHERE id=?').run(JSON.stringify(point?{[point]:'deny'}:{}),'b-review');
 try{
  for(const [,menu] of entries)for(const [action,point] of [['restore','edit'],['purge','delete']]){override(menu+'.'+point);await deniedCase('POST','trash/'+action,action==='restore'?{id:'review-'+menu}:{ids:['review-'+menu],confirmation:'彻底删除'},'review');}
  override('directory.delete');await deniedCase('POST','trash/purge',{ids:['review-sources','review-directory'],confirmation:'彻底删除'},'review');
 }finally{override();}
});
test('HTTP-REVIEW enabling outbound plans and save-triggered calculations require run before any mutation',async()=>{
 const override=point=>fixture.db.prepare('UPDATE app_users SET permission_overrides=? WHERE id=?').run(JSON.stringify(point?{[point]:'deny'}:{}),'b-review');
 try{for(const [route,point,body] of [['wecom/save','wecom.run',{enabled:true,time:'21:40'}],['source-alerts/save','alerts.run',{enabled:true,sourceId:'source-b'}],['custom-materials/save','custom.run',{}],['simulations/save','simulation.run',{combinationId:ids.comboB}],['simulations/selection','simulation.run',{id:crypto.randomUUID()}]]){
   if(route==='simulations/selection')json('b','simulationPlan:'+body.id,{id:body.id});override(point);await deniedCase('POST',route,body,'review');
  }}finally{override();}
});
test('HTTP-STATE-FIELDS exact fields for three templates and every owned menu deny; unknown fields are never returned',async()=>{
 const full='collectionSchedule count customMaterials drawSchedule drawScheduleState drawSource drawSync draws folders forecastAutomation global historySource historySync jobs overviewDisplay page pageSize ranking rankingSummary rows rules runtime scheduleInfo scheduler sourceCatalog sources stats trash trend'.split(' ').sort();
 const keys=value=>Object.keys(value).sort();
 for(const template of ROLE_TEMPLATES){
  const id='fields-'+template.role;fixture.db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id,permission_overrides) VALUES(?,?,?,?,?,1,?,?,?,?,?)').run(id,id,id,fixture.hash,template.role,'now','tenant','b',template.id,'{}');
  const login=await request('POST','auth/login',{username:id,password:fixture.password},'anonymous');assert.equal(login.status,200,login.text);cookies[id]=login.response.headers.get('set-cookie').split(';')[0];
  const result=await request('GET','state?view=sources',undefined,id);assert.equal(result.status,200,result.text);assert.deepEqual(keys(result.value),full,template.role);
 }
 try{for(const [menu,fields] of Object.entries(STATE_FIELDS)){
   fixture.db.prepare('UPDATE app_users SET permission_overrides=? WHERE id=?').run(JSON.stringify({[menu+'.view']:'deny'}),'b-review');
   const view=menu==='sources'?'archive':'sources',result=await request('GET','state?view='+view,undefined,'review');assert.equal(result.status,200,result.text);
   const shared=new Set(Object.entries(STATE_FIELDS).filter(([key])=>key!==menu).flatMap(([,value])=>value)),removed=new Set(fields.filter(field=>!shared.has(field)));assert.deepEqual(keys(result.value),full.filter(field=>!removed.has(field)),menu);
  }}finally{fixture.db.prepare('UPDATE app_users SET permission_overrides=? WHERE id=?').run('{}','b-review');}
 const granted=effectivePermissions(ROLE_TEMPLATES[0].permissions);assert.deepEqual(keys(stateFields(Object.fromEntries([...full,'futureSecret','futureLease'].map(k=>[k,true])),p=>granted.includes(p))),full);
});
test('HTTP-PERMISSIONS platform-granted custom overrides beat role names and changes revoke Android sessions',async()=>{
 const created=await request('POST','users/create',{username:'managed_b',name:'受限用户',password:fixture.password,role:'admin',tenantId:'b',permissionOverrides:{'sources.delete':'deny'}},'platform');assert.equal(created.status,200,created.text);
 const login=await request('POST','auth/login',{username:'managed_b',password:fixture.password},'anonymous',{'user-agent':'PeriodObserverAndroid/1.1.0'});assert.equal(login.status,200,login.text);cookies.managed=login.response.headers.get('set-cookie').split(';')[0];
 await deniedCase('POST','sources/delete',{ids:['source-b']},'managed');
 const changed=await request('POST','users/update',{id:created.value.id,name:'受限用户',role:'viewer',tenantId:'b',enabled:true},'platform');assert.equal(changed.status,200,changed.text);
 const expired=await request('GET','state?view=sources',undefined,'managed');assert.equal(expired.status,401);
 const before=(await request('GET','state?view=sources')).status;assert.equal(before,200);
 const quota=await request('POST','platform/tenants/update',{id:'b',quotas:{max_sources:30}},'platform');assert.equal(quota.status,200,quota.text);
 assert.equal((await request('GET','state?view=sources')).status,200,'quota-only updates must preserve sessions');
});


test('HTTP-STAGE4 platform records/CSV aggregate selected tenants readonly, forbid tenant users, and audit access',async()=>{
 for(const kind of ['sources','materials','draws','statistics','ranking','ledgers']){
  await deniedCase('GET','platform/records?kind='+kind,undefined,'b');
  const before=businessHash(),r=await request('GET','platform/records?kind='+kind,undefined,'platform');assert.equal(r.status,200,r.text);assert.equal(businessHash(),before);assert.ok(r.value.columns.includes('tenant_name'));assert.ok(r.value.rows.every(row=>row.tenant_id&&row.tenant_name));
  let sum=0;for(const tenantId of ['default','b']){const selected=await request('GET','platform/records?kind='+kind+'&tenantId='+tenantId,undefined,'platform');assert.equal(selected.status,200);sum+=selected.value.total;assert.ok(selected.value.rows.every(row=>row.tenant_id===tenantId));}assert.equal(sum,r.value.total);if(kind==='ranking'){const own=(await request('GET','state?view=sources')).value.sources;for(const source of own){const row=r.value.rows.find(item=>item.tenant_id==='b'&&item.name===source.name);for(const key of ['total','win','loss','settled','rate','errorRate','collectionFailed','pending','review'])assert.equal(row[key],source.stats[key],key);}}
  const csv=await request('GET','platform/records?kind='+kind+'&format=csv',undefined,'platform');assert.equal(csv.status,200);assert.match(csv.response.headers.get('Content-Type'),/^text[/]csv/);assert.ok(csv.text.includes('tenant_name'));
 }
 await deniedCase('GET','platform/records?tenantId=default&format=csv',undefined,'b');
 assert.ok(fixture.db.prepare("SELECT 1 FROM platform_audit_logs WHERE action='all-tenants-records'").get());
 const r=await request('GET','state?view=archive',undefined,'b');for(const source of r.value.sourceCatalog)assert.deepEqual(Object.keys(source).sort(),['id','name','kind','year','folder_id','stats'].sort());
});


test('HTTP-STAGE4 export JSON needs export permission; cost restore uses its own point',async()=>{
 const overrides=value=>fixture.db.prepare('UPDATE app_users SET permission_overrides=? WHERE id=?').run(JSON.stringify(value),'b-review');
 try{
  overrides({'materials.export':'deny'});await deniedCase('GET','state?view=archive&format=export-json',undefined,'review');assert.equal((await request('GET','state?view=archive',undefined,'review')).status,200);
  overrides({'cost.delete':'deny'});let row=(await request('GET','cost-ledger')).value.rows[0];await deniedCase('POST','cost-ledger/void',{id:row.id,revision:row.revision,voided:true},'review');
  let r=await request('POST','cost-ledger/void',{id:row.id,revision:row.revision,voided:true});assert.equal(r.status,200,r.text);row=r.value.entry;
  overrides({'cost.restore':'deny'});await deniedCase('POST','cost-ledger/void',{id:row.id,revision:row.revision,voided:false},'review');
  overrides({'cost.delete':'deny'});r=await request('POST','cost-ledger/void',{id:row.id,revision:row.revision,voided:false},'review');assert.equal(r.status,200,r.text);
 }finally{overrides({});}
});


test('HTTP-CSV both state and platform exports neutralize archived formula raw text',async()=>{
 for(const [i,raw] of formulaSamples.entries())fixture.db.prepare('INSERT INTO predictions(tenant_id,id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen) VALUES(?,?,?,?,?,?,?,?,?,?)').run('b','csv-'+i,'source-b',2026,String(81+i).padStart(3,'0'),'numbers',raw,'{}','2026-01-01','2026-01-01');
 for(const [path,user] of [['state?view=archive&source=source-b&format=csv','b'],['platform/records?kind=materials&tenantId=b&format=csv','platform']]){const result=await request('GET',path,undefined,user);assert.equal(result.status,200,result.text);const [columns,...rows]=parseCsv(result.text),raw=columns.indexOf('raw');assert.ok(raw>=0);for(const value of formulaSamples)assert.ok(rows.some(row=>row[raw]==="'"+value),path+' did not neutralize a formula prefix');}
});
test('HTTP-STAGE6 no API or service operation can set readiness or restore private activation state',async()=>{const before=fixture.db.prepare("SELECT value FROM platform_state WHERE key='tenancyReleaseReadiness'").get().value;
 for(const user of ['b','platform'])for(const [route,body] of [['settings',{key:'tenancyReleaseReadiness',value:{version:1}}],['service',{operation:'enableReadiness'}],['platform/readiness',{ready:true}],['platform/restore-automation',{tenantId:'default'}]]){const r=await request('POST',route,body,user);assert.ok([403,404].includes(r.status),route+' '+r.status);assert.equal(fixture.db.prepare("SELECT value FROM platform_state WHERE key='tenancyReleaseReadiness'").get().value,before);}
 for(const kind of ['platform_state','_restore_sources','_restore_settings']){const r=await request('GET','platform/records?kind='+kind,undefined,'platform');assert.equal(r.status,422);}
});
