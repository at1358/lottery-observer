import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import {equal} from '../lib/password.mjs';

// Exercise the actual account function with runtime bindings replaced. This
// avoids importing a Worker binding or a live Next request into unit tests.
const file=ts.createSourceFile('accounts.ts',readFileSync(new URL('../lib/accounts.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
const declaration=file.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='authorizeService');
const code=ts.transpileModule(declaration.getText(file).replace(/^export\s+/,''),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nauthorizeService;';
function harness({standalone=false,identity=null,admin=false,token='',tenancy=null}={}){
 let checks=0;
 const forbidden=(message='没有操作权限',status=403)=>{throw Object.assign(Error(message),{status});};
 const authorize=runInNewContext(code,{tenantRuntime:()=>tenancy,standalone:()=>standalone,config:{COLLECTOR_SERVICE_TOKEN:token},equal,forbidden,getChatGPTUser:async()=>identity,requirePrincipal:async(write,administrator)=>{checks++;assert.equal(write,false);assert.equal(administrator,true);if(!identity)forbidden('请先登录',401);if(!admin)forbidden();return identity;}});
 return {authorize,checks:()=>checks};
}
const request=authorization=>new Request('https://observer.example/api/tick',{headers:authorization?{authorization}:undefined});
test('Workers backend request without platform identity fails closed before execution',async()=>{
 const h=harness();await assert.rejects(h.authorize(request()),error=>error.status===401);assert.equal(h.checks(),0);
});
test('Workers platform identity still requires the independent administrator check',async()=>{
 const denied=harness({identity:{id:'viewer'}});await assert.rejects(denied.authorize(request()),error=>error.status===403);assert.equal(denied.checks(),1);
 const allowed=harness({identity:{id:'owner'},admin:true});await allowed.authorize(request());assert.equal(allowed.checks(),1);
});
test('Linux valid service token works without a browser session',async()=>{
 const h=harness({standalone:true,token:'unit-service-token'});await h.authorize(request('Bearer unit-service-token'));assert.equal(h.checks(),0);
});
test('Linux absent or incorrect service token never bypasses authentication',async()=>{
 for(const value of ['', 'Bearer incorrect']){const h=harness({standalone:true,token:'unit-service-token'});await assert.rejects(h.authorize(request(value)),error=>error.status===401);assert.equal(h.checks(),1);}
});
test('Linux authenticated administrator fallback is preserved and empty configured tokens do not authorize',async()=>{
 const h=harness({standalone:true,identity:{id:'owner'},admin:true});await h.authorize(request());assert.equal(h.checks(),1);
 const empty=harness({standalone:true});await assert.rejects(empty.authorize(request('Bearer ')),error=>error.status===401);
});
test('upgraded Linux service delegates to the guarded context and never grants an unauthenticated fallback',async()=>{
 const h=harness({standalone:true,token:'unit-service-token',tenancy:{authorizeService(){throw Object.assign(Error('missing tenant operation context'),{status:403});}}});
 await assert.rejects(h.authorize(request('Bearer unit-service-token')),error=>error.status===403);assert.equal(h.checks(),0);
});
