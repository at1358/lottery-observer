import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
const base=process.env.QA_BASE_URL;if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base||''))throw Error('Isolated localhost QA only');let cookie='';
async function api(route,data,status=200){const r=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),v=await r.json();assert.equal(r.status,status,route+': '+JSON.stringify(v));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return v;}
await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
const db=new DatabaseSync(path.join(process.env.QA_DATA_DIR,'observer.sqlite'));
const sources=[];
for(const [i,kind,body] of [[1,'15码','【01 02 03 04 05 06 07 08 09 10 11 12 13 14 15】'],[2,'15码','【08 09 10 11 12 13 14 15 16 17 18 19 20 21 22】'],[3,'杀尾','【9尾】'],[4,'15码','【16 17 18 19 20 21 22 23 24 25 26 27 28 29 30】']]){
 const s=await api('source',{name:'QA 评分'+i+'【'+kind+'】',kind,year:2026,url:'',selector:'auto',enabled:false,interval:60});sources.push(s);
 if(i!==4)await api('crawl',{id:s.id,text:'305期【'+kind+'】\n'+body});
}
const expectedKey='expectedDrawPeriods',oldExpected=db.prepare('SELECT value FROM settings WHERE key=?').get(expectedKey)?.value;
const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(expectedKey,JSON.stringify({'2026-305':{year:2026,issue:'305',date:today}}));
const webhookBefore=readFileSync(process.env.QA_WECOM_LOG,'utf8');
if(!existsSync(process.env.QA_FETCH_LOG))writeFileSync(process.env.QA_FETCH_LOG,'');
try{
 db.prepare('UPDATE sources SET url=? WHERE id=?').run('https://qa-http-client-entry.example/missing-score.html',sources[3].id);
 const fetchBefore=readFileSync(process.env.QA_FETCH_LOG,'utf8');
 const saved=await api('combinations/save',{name:'QA 多来源固定15码',year:2026,algorithm:'score15',scoring:{version:1,minimumSources:3,missingPolicy:'available'},baseMode:'all',steps:sources.map(s=>({type:'source',sourceId:s.id,mode:'auto'})),targetMode:'upcoming',historyScope:'all',cutoff:'23:59',calculation:{enabled:false,mode:'daily',time:'19:00',interval:120,refreshSources:false},push:{enabled:false,time:'19:05'}}),plan=saved.plan;
 assert.equal(plan.algorithm,'score15');assert.equal(plan.scoring.minimumSources,3);assert.equal(plan.calculation.enabled,false);assert.equal(plan.push.enabled,false);
 const result=(await api('combinations/calculate',{id:plan.id,issue:305})).result;
 assert.equal(result.status,'complete');assert.equal(result.numbers.length,15);assert.equal(new Set(result.numbers).size,15);assert.equal(result.scoringSummary.includedSources,3);assert.equal(result.scoringSummary.skippedSources,1);
 assert.ok(result.trace.some(t=>t.sourceId===sources[3].id&&t.status==='skipped'));assert.ok(result.scoreDetails.length===49);
 assert.equal(readFileSync(process.env.QA_FETCH_LOG,'utf8'),fetchBefore,'Available archived-only scoring must not fetch missing sources');
 let state=await api('combinations?plan='+plan.id);assert.equal(state.currentResult.algorithm,'score15');assert.equal(state.currentResult.scoreDetails.length,49);
 const firstHash=result.algorithmHash;
 const changed=(await api('combinations/save',{...plan,scoring:{...plan.scoring,missingPolicy:'strict'}})).plan;
 state=await api('combinations?plan='+plan.id);assert.ok(!state.currentResult||state.currentResult.algorithmHash!==firstHash);assert.equal(state.plans.find(p=>p.id===plan.id).runtime.lastResultId,null);
 const strict=(await api('combinations/calculate',{id:plan.id,issue:305})).result;assert.equal(strict.status,'blocked');assert.equal(strict.numbers.length,0);assert.notEqual(strict.algorithmHash,firstHash);
 const reused=await api('combinations/save',{...changed,scoring:{...changed.scoring,minimumSources:2,missingPolicy:'available'}});const recalculated=(await api('combinations/calculate',{id:plan.id,issue:305})).result;assert.equal(recalculated.status,'complete');assert.equal(recalculated.total,15);assert.notEqual(recalculated.algorithmHash,strict.algorithmHash);
 await api('combinations/save',{...reused.plan,scoring:{version:999,minimumSources:3,missingPolicy:'available'}},400);
 assert.equal(readFileSync(process.env.QA_WECOM_LOG,'utf8'),webhookBefore,'No real or mocked notification should be sent while disabled');
 const numbers='01 02 03 04 05 06 07 08 09 10 11 12 13 14 15';
 const missingOwn=(await api('custom-materials/save',{type:'manual-numbers',name:'QA 缺305期自建',year:2026,declaredCount:15,sourceText:'304期【'+numbers+'】'})).plan;
 const duplicateOwn=(await api('custom-materials/save',{type:'manual-numbers',name:'QA 同支持集合自建',year:2026,declaredCount:15,sourceText:'305期【'+numbers+'】'})).plan;
 const ownPlan=(await api('combinations/save',{...plan,id:undefined,revision:undefined,name:'QA 缺项自建仍可推送',steps:[...plan.steps,{type:'custom',materialId:missingOwn.id,mode:'auto'},{type:'custom',materialId:duplicateOwn.id,mode:'auto'}]})).plan;
 const ownResult=(await api('combinations/calculate',{id:ownPlan.id,issue:305})).result;assert.equal(ownResult.status,'complete');assert.equal(ownResult.scoringSummary.skippedSources,2);assert.equal(ownResult.scoringSummary.deduplicatedSources,1);
 await api('wecom/save',{webhook:'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=qa-only-robot-key-001',enabled:false,time:'21:40'});
 assert.equal((await api('combinations/send',{id:ownPlan.id,resultId:ownResult.id})).sent,true);
 const mocked=readFileSync(process.env.QA_WECOM_LOG,'utf8');assert.match(mocked,/组合评分15码/);assert.equal((await api('combinations/send',{id:ownPlan.id,resultId:ownResult.id})).skipped,true);assert.equal(readFileSync(process.env.QA_WECOM_LOG,'utf8'),mocked);
 db.prepare('UPDATE sources SET url=? WHERE id=?').run('https://qa-http-client-entry.example/failed-existing-score.html',sources[2].id);
 const recoveryPlan=(await api('combinations/save',{...plan,id:undefined,revision:undefined,name:'QA 刷新失败不可重用旧行',calculation:{...plan.calculation,refreshSources:true}})).plan;
 let failed=(await api('combinations/calculate',{id:recoveryPlan.id,issue:305})).result;assert.equal(failed.status,'blocked');assert.equal(failed.scoringSummary.includedSources,2);assert.ok(failed.scoreDetails.every(r=>!r.selected));
 const attempted=readFileSync(process.env.QA_FETCH_LOG,'utf8').length;
 failed=(await api('combinations/calculate',{id:recoveryPlan.id,issue:305,onlyMissing:true})).result;assert.equal(failed.status,'blocked');assert.equal(failed.scoringSummary.includedSources,2);assert.ok(readFileSync(process.env.QA_FETCH_LOG,'utf8').length>attempted,'Recovery with refresh enabled must actually retry failed sources');
 writeFileSync(path.join(process.env.QA_DATA_DIR,'baofu-column.html'),'<html><body><h2>QA 评分3【杀尾】</h2><p>305期【杀尾】【9尾】</p></body></html>');
 db.prepare('UPDATE sources SET url=?,content_url=?,selector=?,locator_identity=NULL WHERE id=?').run('https://qa-baofu.example/score-tail.html','','auto',sources[2].id);
 const recovered=(await api('combinations/calculate',{id:recoveryPlan.id,issue:305,onlyMissing:true})).result;assert.equal(recovered.status,'complete');assert.equal(recovered.total,15);assert.ok(recovered.collection.some(r=>r.sourceId===sources[2].id&&r.status==='success'));
 console.log('PASS: score15 save/calculate/history, fixed15, archived-only no fetch, skip/strict, fingerprint invalidation, version reject, skipped custom mock push and dedup, failed refresh old-row exclusion/retry/success recovery');
}finally{if(oldExpected===undefined)db.prepare('DELETE FROM settings WHERE key=?').run(expectedKey);else db.prepare('UPDATE settings SET value=? WHERE key=?').run(oldExpected,expectedKey);db.close();}
