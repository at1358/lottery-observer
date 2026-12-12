import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import path from 'node:path';
const base=process.env.QA_BASE_URL;
if(!/^http:\/\/127\.0\.0\.1:5\d{3}$/.test(base||'')||!process.env.QA_DATA_DIR)throw Error('Isolated local database required');
let cookie='';
async function api(route,data,status=200){
 const response=await fetch(base+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),value=await response.json();
 assert.equal(response.status,status,route+': '+JSON.stringify(value));if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return value;
}
const db=new DatabaseSync(path.join(process.env.QA_DATA_DIR,'observer.sqlite'));
const hash=()=>createHash('sha256').update(JSON.stringify({sources:db.prepare('SELECT * FROM sources ORDER BY id').all(),predictions:db.prepare('SELECT * FROM predictions ORDER BY id').all(),draws:db.prepare('SELECT * FROM draws ORDER BY id').all(),settings:db.prepare("SELECT * FROM settings WHERE key<>'rankingZodiacPlans' ORDER BY key").all()})).digest('hex');
try{
 await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
 const before=hash(),initial=await api('ranking/zodiacs');assert.equal(initial.result,null);
 const created=await api('ranking/zodiacs/save',{name:'QA 单租户底部杀肖',year:2097,count:1,revision:initial.revision});
 let state=await api('ranking/zodiacs?plan='+created.id);assert.equal(state.result.stats.total,4);assert.equal(state.result.stats.settled,3);assert.ok(state.result.rows.every(r=>r.selected.length===1));assert.equal(state.result.plan.position,'bottom');assert.equal(hash(),before);
 await api('ranking/zodiacs/save',{id:created.id,name:'QA 编辑',year:2097,count:1,revision:state.revision});state=await api('ranking/zodiacs?plan='+created.id);assert.equal(state.result.plan.name,'QA 编辑');assert.equal(hash(),before);
 await api('ranking/zodiacs/save',{id:created.id,name:'QA 头部',year:2097,count:1,position:'top',revision:state.revision});state=await api('ranking/zodiacs?plan='+created.id);assert.equal(state.result.plan.position,'top');assert.ok(state.result.rows.every(r=>r.selected.every(s=>s.rank===1)));assert.equal(hash(),before);
 await api('ranking/zodiacs/save',{id:created.id,name:'QA 旧客户端编辑',year:2097,count:1,revision:state.revision});state=await api('ranking/zodiacs?plan='+created.id);assert.equal(state.result.plan.position,'top');
 await api('ranking/zodiacs/save',{name:'bad position',year:2097,count:1,position:'head',revision:state.revision},400);assert.equal((await api('ranking/zodiacs')).revision,state.revision);
 await api('ranking/zodiacs/save',{name:'bad',year:2097,count:13,revision:state.revision},400);
 await api('auth/login',{username:'qa-viewer',password:'Reset-local-only-password-9276'});
 assert.equal((await api('ranking/zodiacs')).result.stats.settled,3);
 for(const action of ['save','delete'])await api('ranking/zodiacs/'+action,{id:created.id,name:'forged',year:2097,count:1,revision:state.revision},403);
 assert.equal(hash(),before);
 await api('auth/login',{username:'qa-admin',password:'Local-only-admin-Password-9276'});
 await api('ranking/zodiacs/delete',{id:created.id,revision:state.revision});assert.equal((await api('ranking/zodiacs')).plans.length,0);await api('ranking/zodiacs?plan='+created.id,undefined,404);assert.equal(hash(),before);
 console.log('PASS: legacy single-tenant top/bottom zodiac ranking save/read/edit/delete, old-client position preservation, full-history stats, independent review, readonly denial, invalid position/count and immutable original datasets. No external sends.');
}finally{db.close();}
