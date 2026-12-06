import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {baoteUrl} from './fixtures/client-document.mjs';
const base=process.env.QA_BASE_URL;if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base||'')||!process.env.QA_FETCH_LOG)throw Error('Isolated QA required');
let cookie='';
async function api(route,data,status=200){const r=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),value=await r.json();assert.equal(r.status,status,route+':'+JSON.stringify(value));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return value;}
await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
const db=new DatabaseSync(path.join(process.env.QA_DATA_DIR,'observer.sqlite')),dir=process.env.QA_DATA_DIR,write=(name,value)=>writeFileSync(path.join(dir,name),value),name='沧笙踏歌【36码中特】',numbers=Array.from({length:36},(_,i)=>String(i+1).padStart(2,'0')).join(' '),raw='340期:【36码中特】开:？00准\n'+numbers;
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
write('recovery-widget-mode.txt','challenge');const failed=await api('sources/crawl',{id:seed.id},400);assert.match(failed.error,/浏览器安全验证/);assert.doesNotMatch(failed.error,/响应格式已变化/);
write('recovery-widget-mode.txt','valid');await api('sources/crawl',{id:seed.id});
const requests=readFileSync(process.env.QA_FETCH_LOG,'utf8').trim().split('\n').map(line=>JSON.parse(line));assert.ok(requests.filter(r=>r.kind==='recovery-widget').length>=3);assert.ok(requests.filter(r=>r.kind==='recovery-widget').every(r=>r.referer==='https://qa-recovery-public-entry.example/'));
assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok');db.close();
console.log('PASS: blocked entry redirect is never visited, retained same-author public body recovers, other author is rejected, schedules and first archives survive, public widget retains entry Referer and accurately reports verification.');
