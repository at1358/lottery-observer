import test from 'node:test';
import assert from 'node:assert/strict';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {settingMenu} from '../lib/tenancy/store.mjs';
import {SETTINGS_POLICY,GET_POLICY,POST_POLICY,OPERATION_POLICY} from '../lib/tenancy/route-policy.mjs';
import {requireTenantHttps} from '../lib/tenancy/https-policy.mjs';
test('settings own menus and stored workspace, including runtime/result keys, cannot be forged',async()=>{
 const f=await tenantFixture();try{
  for(const [key,menu] of [['overviewDisplay','overview'],['sourceNavigation:a','sources'],['sourceReference:a:2026','reference'],['sourceReferenceArchive:a:2026:x','reference'],['purgedPeriod:a:2026:001','materials']])assert.equal(settingMenu(key),menu);
  f.db.prepare('INSERT INTO settings VALUES(?,?,?)').run('default','combinationPlan:quick',JSON.stringify({workspace:'quick'}));
  for(const key of ['combinationPlan:quick','combinationResult:quick:2026:001','combinationRuntime:quick','combinationLease:quick'])assert.equal(settingMenu(key,{db:f.db,tenantId:'default'}),'quick');
  assert.throws(()=>settingMenu('combinationPlan:quick',{db:f.db,tenantId:'default',value:{workspace:'combinations'}}),e=>e.status===403);
  assert.throws(()=>settingMenu('combinationPlan:quick',{db:f.db,tenantId:'default',value:{}}),e=>e.status===403);
 }finally{f.close();}
});
test('legacy and zodiac ranking routes remain exhaustive and generic settings allow exactly seven keys',()=>{
 assert.equal(Object.keys(GET_POLICY).length,15);assert.equal(Object.keys(POST_POLICY).length,59);assert.equal(Object.keys(OPERATION_POLICY).length,25);
 assert.equal(GET_POLICY['ranking/zodiacs'],'ranking.view');assert.equal(POST_POLICY['ranking/zodiacs/save'],'ranking.edit');assert.equal(POST_POLICY['ranking/zodiacs/delete'],'ranking.edit');assert.equal(settingMenu('rankingZodiacPlans'),'ranking');
 assert.deepEqual(Object.keys(SETTINGS_POLICY).sort(),['collectionSchedule','drawSchedule','customMaterialSchedule','rules','drawSource','historySource','overviewDisplay'].sort());
 for(const key of ['scheduler','drawScheduleState','customMaterialScheduleLease','combinationRuntime:a','wecomDelivery:a','probabilityForecastRuntime','tenantTickLease','tenantTickState'])assert.equal(SETTINGS_POLICY[key],undefined);
});
test('verified socket metadata defeats HTTPS URL or forwarded-header spoofing, including platform login',()=>{
 const r=new Request('https://observer.example/login',{headers:{'x-forwarded-proto':'https','x-forwarded-host':'observer.example'}});
 for(const identity of ['tenant','platform_admin']){
  assert.throws(()=>requireTenantHttps(r,{publicOrigin:'https://observer.example'}),e=>e.status===403,identity+' missing actual socket metadata');
  assert.throws(()=>requireTenantHttps(r,{publicOrigin:'https://observer.example',tlsVerified:false,remoteAddress:'8.8.8.8',trustedProxy:true}),e=>e.status===403,identity);
  assert.throws(()=>requireTenantHttps(r,{publicOrigin:'https://observer.example',tlsVerified:false,remoteAddress:'127.0.0.1',trustedProxy:false}),e=>e.status===403,identity);
 }
});
