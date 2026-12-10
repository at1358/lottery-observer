import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';import vm from 'node:vm';import ts from 'typescript';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {sessionContext,validateContext,denied} from '../lib/tenancy/context.mjs';
import {withTenantRequest,currentTenantRequest,prepareTenantStatement} from '../lib/tenancy/request-context.mjs';
const definitions=[
 ['grouped-number-repair-service','repairGroupedNumberInterpretations','号码','诸葛孔明【主攻⑨码】','001期:【主攻⑨码】特开:？00准\n主:04 16 21 27 28 31 33 42 45\n攻:08 09 23 24 34 36 39 40 47'],
 ['kingdom-repair-service','repairKingdomInterpretations','生肖','一国三肖','001期:【一国三肖】特开:？00准\n吴国:兔龙蛇 蜀国:羊马鸡 魏国:狗牛鼠\n吴:虎兔龙蛇\n蜀:马羊猴鸡\n魏:鼠牛狗猪'],
 ['recommendation-history-service','ensureRecommendationHistory','15码','主攻15码','001期:主攻15码【01 02 03 04 05 06 07 08 09 10 11 12 13 14 15】'],
];
for(const [moduleName,functionName,kind,name,raw] of definitions)test(moduleName+': concurrent tenants repair independently; readonly A cannot share or suppress B',async()=>{
 const f=await tenantFixture();try{
  f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now')");
  f.db.prepare('INSERT INTO app_users(id,username,name,password_hash,role,enabled,created_at,user_kind,tenant_id,template_id) VALUES(?,?,?,?,?,1,?,?,?,?)').run('b-user','b_user','B',f.hash,'admin','now','tenant','b','builtin:admin');
  const contexts={default:sessionContext(f.db,f.session('a')),b:sessionContext(f.db,f.session('b-user'))};
  const statement=(sql,args)=>{const q=prepareTenantStatement(f.db,sql,args);return {q,native:f.db.prepare(q.sql)};};
  const db={batch:async commands=>{f.db.exec('BEGIN IMMEDIATE');try{const out=commands.map(({sql,args})=>{const {q,native}=statement(sql,args);return {meta:{changes:native.run(...q.args).changes}};});f.db.exec('COMMIT');return out;}catch(e){f.db.exec('ROLLBACK');throw e;}}};
  const api={db:()=>db,stmt:(sql,...args)=>({sql,args}),list:async(sql,...args)=>{await new Promise(resolve=>setImmediate(resolve));const {q,native}=statement(sql,args);return native.all(...q.args);}};
  const modules=new Map(),load=file=>{if(modules.has(file))return modules.get(file);const exports={},url=new URL('../lib/'+file+'.ts',import.meta.url),nativeRequire=createRequire(url);modules.set(file,exports);
   const code=ts.transpileModule(readFileSync(url,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   const requireModule=specifier=>specifier==='./db'?api:specifier==='./tenant-access'?{maintenanceTenant(){const state=currentTenantRequest();if(!state.writeAllowed)throw denied();return validateContext(f.db,state.context,{permission:state.permission,write:true}).tenantId;}}:definitions.some(d=>'./'+d[0]===specifier)?load(specifier.slice(2)):nativeRequire(specifier);
   vm.runInNewContext(code,{exports,module:{exports},require:requireModule,crypto:globalThis.crypto,console},{filename:url.pathname});return exports;};
  const repair=load(moduleName)[functionName],invoke=(tenant,write)=>withTenantRequest(f.db,contexts[tenant],write?'materials.run':'materials.view',write,repair);
  const seed=suffix=>{for(const tenant of ['default','b']){
   f.db.prepare('INSERT OR IGNORE INTO sources(tenant_id,id,name,kind,year,created_at) VALUES(?,?,?,?,2026,?)').run(tenant,'repair',name,kind,'2026-01-01');
   f.db.prepare('INSERT INTO predictions(tenant_id,id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen) VALUES(?,?,?,2026,?,?,?,?,?,?)').run(tenant,'repair-'+suffix,'repair',suffix,kind,raw,JSON.stringify({values:[],valid:false}),'2026-01-01','2026-01-01');
   if(moduleName==='recommendation-history-service')f.db.prepare("INSERT INTO revisions(tenant_id,id,prediction_id,raw,created_at,change_type) VALUES(?,?,?,?,?,'legacy')").run(tenant,'revision-'+suffix,'repair-'+suffix,raw,'2026-01-02');
  }};
  const repaired=(tenant,suffix)=>moduleName==='recommendation-history-service'?f.db.prepare('SELECT change_type FROM revisions WHERE tenant_id=? AND id=?').get(tenant,'revision-'+suffix).change_type!=='legacy':JSON.parse(f.db.prepare('SELECT parsed FROM predictions WHERE tenant_id=? AND id=?').get(tenant,'repair-'+suffix).parsed).valid;
  seed('001');await Promise.all([invoke('default',true),invoke('b',true)]);assert.equal(repaired('default','001'),true);assert.equal(repaired('b','001'),true);
  seed('002');const before=JSON.stringify(f.db.prepare("SELECT * FROM predictions WHERE tenant_id='default'").all());
  const results=await Promise.allSettled([invoke('default',false),invoke('b',true)]);assert.equal(results[0].status,'rejected');assert.equal(results[0].reason.status,403);assert.equal(results[1].status,'fulfilled');
  assert.equal(repaired('default','002'),false);assert.equal(repaired('b','002'),true);assert.equal(JSON.stringify(f.db.prepare("SELECT * FROM predictions WHERE tenant_id='default'").all()),before);
 }finally{f.close();}
});
