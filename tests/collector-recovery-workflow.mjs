import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {baoteUrl} from './fixtures/client-document.mjs';
import {collectSourceBatch} from '../lib/source-crawl-batch.mjs';
const base=process.env.QA_BASE_URL;if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base||'')||!process.env.QA_FETCH_LOG)throw Error('Isolated QA required');
let cookie='';
async function api(route,data,status=200){const r=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),value=await r.json();assert.equal(r.status,status,route+':'+JSON.stringify(value));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return value;}
await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
const db=new DatabaseSync(path.join(process.env.QA_DATA_DIR,'observer.sqlite')),dir=process.env.QA_DATA_DIR,write=(name,value)=>writeFileSync(path.join(dir,name),value),name='沧笙踏歌【36码中特】',numbers=Array.from({length:36},(_,i)=>String(i+1).padStart(2,'0')).join(' '),raw='340期:【36码中特】开:？00准\n'+numbers;
const priorExpected=db.prepare("SELECT value FROM settings WHERE key='expectedDrawPeriods'").get();db.prepare("DELETE FROM settings WHERE key='expectedDrawPeriods'").run();
const body=title=>'<section><h2>'+title+'</h2><p>'+raw.replace('\n','<br>')+'</p></section>';
write('recovery-body.html',body(name));
const saved=await api('source',{name,url:'https://qa-recovery-body.example/',year:2026,kind:'36码',sample:raw,selector:'auto',entry_mode:'direct',interval:120,schedule_mode:'daily',daily_time:'11:00',enabled:false,collectNow:true});assert.equal(saved.warning,null);
db.prepare('UPDATE sources SET url=?,entry_mode=?,entry_keyword=? WHERE id=?').run('https://qa-recovery-entry.example/','navigation',name,saved.id);
const original=()=>db.prepare('SELECT id,raw,parsed,first_seen FROM predictions WHERE source_id=?').all(saved.id),before=original(),scheduled=db.prepare('SELECT next_run FROM sources WHERE id=?').get(saved.id).next_run;
const preview=await api('preview',db.prepare('SELECT * FROM sources WHERE id=?').get(saved.id));assert.equal(preview.rows[0].parsed.values.length,36);assert.match(preview.navigation[0].label,/已阻止/);
assert.equal((await api('sources/crawl',{id:saved.id})).inserted,0);assert.deepEqual(original(),before);assert.equal(db.prepare('SELECT next_run FROM sources WHERE id=?').get(saved.id).next_run,scheduled);
write('recovery-body.html',body('其他作者【36码中特】'));await api('sources/crawl',{id:saved.id},400);assert.deepEqual(original(),before);
assert.equal(db.prepare('SELECT locator_identity FROM sources WHERE id=?').get(saved.id).locator_identity,name);
write('recovery-body.html',body(name));await api('sources/crawl',{id:saved.id});
// Existing public widget: keep browser-style entry referrer and report an actual
// verification response instead of claiming the data format was changed.
const seed=await api('source',{name:'1903兔年【24码爆特】精彩好料',url:baoteUrl,year:2026,kind:'24码',sample:'313期:【24码爆特】开:？00准\n'+numbers.split(' ').slice(0,24).join(' '),selector:'auto',entry_mode:'direct',interval:120,enabled:false,collectNow:true});assert.equal(seed.warning,null);
db.prepare('UPDATE sources SET url=?,entry_mode=? WHERE id=?').run('https://qa-recovery-public-entry.example/','redirect',seed.id);
write('recovery-widget-mode.txt','valid');await api('sources/crawl',{id:seed.id});
const widgetBefore=db.prepare('SELECT id,raw,parsed,first_seen FROM predictions WHERE source_id=? ORDER BY id').all(seed.id);
write('recovery-public-entry-mode.txt','unsupported-redirect');
const blockedPreview=await api('preview',db.prepare('SELECT * FROM sources WHERE id=?').get(seed.id));assert.match(blockedPreview.navigation[0].label,/已阻止/);assert.equal(blockedPreview.rows[0].parsed.values.length,24);
await api('sources/crawl',{id:seed.id});assert.equal(db.prepare('SELECT error FROM sources WHERE id=?').get(seed.id).error,null);
assert.deepEqual(db.prepare('SELECT id,raw,parsed,first_seen FROM predictions WHERE source_id=? ORDER BY id').all(seed.id),widgetBefore);
write('recovery-public-entry-mode.txt','');
write('recovery-widget-mode.txt','challenge');const failed=await api('sources/crawl',{id:seed.id},400);assert.match(failed.error,/浏览器安全验证/);assert.doesNotMatch(failed.error,/响应格式已变化/);
write('recovery-widget-mode.txt','valid');await api('sources/crawl',{id:seed.id});
const requests=readFileSync(process.env.QA_FETCH_LOG,'utf8').trim().split('\n').map(line=>JSON.parse(line));assert.ok(requests.filter(r=>r.kind==='recovery-widget').length>=3);assert.ok(requests.filter(r=>r.kind==='recovery-widget').every(r=>r.referer==='https://qa-recovery-public-entry.example/'));
write('recovery-widget-mode.txt','');
const staleName='QA 资料尚未发布【36码中特】';write('recovery-body.html',body(staleName).replace('340期','339期'));
const stale=await api('source',{name:staleName,url:'https://qa-recovery-body.example/',year:2026,kind:'36码',sample:raw.replace('340期','339期'),selector:'auto',entry_mode:'direct',interval:120,schedule_mode:'daily',daily_time:'11:00',enabled:true,collectNow:true});assert.equal(stale.warning,null);
const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('expectedDrawPeriods',JSON.stringify({'2026-340':{year:2026,issue:'340',date:today}}));
db.prepare('UPDATE sources SET next_run=? WHERE id=?').run('2026-11-06T03:00:00.000Z',stale.id);
const missing=await api('sources/crawl',{id:stale.id},400);assert.match(missing.error,/第 340 期独立资料/);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM predictions WHERE source_id=? AND issue=\'340\'').get(stale.id).n,0);
const waiting=await collectSourceBatch([{id:stale.id,name:staleName,url:'https://qa-recovery-body.example/'}],async id=>{const response=await fetch(base+'/api/sources/crawl',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({id})}),result=await response.json();if(!response.ok)throw Error(result.error);return result;});
assert.equal(waiting.waiting,1);assert.equal(waiting.failed,0);assert.equal(waiting.success,0);assert.equal(waiting.finished,1);assert.equal(waiting.inserted,0);assert.equal(waiting.rows[0].status,'waiting');
const runtime=db.prepare('SELECT next_run,daily_time,enabled FROM sources WHERE id=?').get(stale.id);
assert.equal(runtime.daily_time,'11:00');assert.equal(runtime.enabled,1);assert.ok(Date.parse(runtime.next_run)<=Date.now()+61*60000);assert.ok(Date.parse(runtime.next_run)>Date.now()+59*60000);
write('recovery-body.html',body(staleName));assert.equal((await api('sources/crawl',{id:stale.id})).inserted,1);assert.equal(db.prepare('SELECT next_run,error FROM sources WHERE id=?').get(stale.id).next_run,runtime.next_run);assert.equal(db.prepare('SELECT error FROM sources WHERE id=?').get(stale.id).error,null);
// Regression for the two production formats. Repeat each crawl to check first-archive immutability.
db.prepare("DELETE FROM settings WHERE key='expectedDrawPeriods'").run();
for(const [source,values] of [
 [{name:'490107.com稳赚15码',locator_identity:'广西汇《稳赚15码》4901077.com',url:'https://h3.wanpz.com/script/490107/dynamic_500069_1.js',kind:'15码',selector:'#yxym',entry_mode:'direct',sample:'340期:稳赚15码【01 02 03 04 05 06 07 08 09 10 11 12 13 14 15】'},[7,10,11,12,19,20,22,26,27,31,34,39,40,42,48]],
 [{name:'各显神通【绝杀⑩码】',url:'https://qa-recovery-lines.example/',kind:'杀号码',selector:'auto',entry_mode:'navigation',entry_keyword:'各显神通',sample:'348期:绝杀⑩码【01 02 03 04 05 06 07 08 09 10】开:？00准'},[8,20,32,44,3,15,27,39,2,14]]
]){
 const added=await api('source',{...source,year:2026,enabled:false,interval:120,collectNow:true});
 assert.equal(added.warning,null,source.name+': '+added.warning);
 const read=()=>db.prepare("SELECT id,raw,first_seen,parsed FROM predictions WHERE source_id=? AND year=2026 AND issue='349'").get(added.id);
 const first=read();assert.ok(first,source.name);const parsed=JSON.parse(first.parsed);
 assert.equal(parsed.valid,true);assert.deepEqual([...parsed.values].sort((a,b)=>a-b),[...values].sort((a,b)=>a-b));
 assert.equal((await api('sources/crawl',{id:added.id})).inserted,0);assert.deepEqual(read(),first);
 console.log('PASS collector 349: '+source.name+' '+values.length+' verified');
}
if(priorExpected)db.prepare('UPDATE settings SET value=? WHERE key=\'expectedDrawPeriods\'').run(priorExpected.value);else db.prepare("DELETE FROM settings WHERE key='expectedDrawPeriods'").run();
assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok');db.close();
console.log('PASS: blocked entry redirect never visited, retained same-author body recovery, first archives and schedules preserved, public widget Referer and verification classification, stale-period batch rejection, hourly enabled retries and complete-period recovery.');
