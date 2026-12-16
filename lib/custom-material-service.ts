import {list,run,db,stmt} from './db';
import {isManualMaterial,validateCustomMaterial,buildCustomMaterial,annualPeriods,customMaterialLabel,materialRuleKey,customMaterialStats} from './custom-material.mjs';
import {periodZodiacResolver} from './period-zodiacs.mjs';
import {customMaterialSchedulePlan} from './custom-material-schedule.mjs';
import {probabilityForecastState} from './probability-forecast-service';
const planKey=(id:string)=>'customMaterialPlan:'+id,rowsKey=(id:string)=>'customMaterialRows:'+id;
const stamp=()=>new Date().toISOString();
async function setting(key:string,fallback:any=null){const [row]=await list('SELECT value FROM settings WHERE key=?',key);return row?JSON.parse(row.value):fallback;}
async function put(key:string,value:any){await run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));}
async function find(id:string){if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('自建栏目编号无效');const plan=await setting(planKey(id));if(!plan)throw Error('该自建栏目不存在');return plan;}
export async function customMaterialSummaries(includeForecast=false){
 const rows=await list("SELECT p.value AS plan,json_extract(r.value,'$.stats') AS stats,CASE WHEN json_type(r.value,'$.stats.latestWin') IS NULL THEN json_extract(r.value,'$.rows') END AS legacyRows,json_extract(r.value,'$.lastCheckedAt') AS checked FROM settings p LEFT JOIN settings r ON r.key='customMaterialRows:'||substr(p.key,length('customMaterialPlan:')+1) WHERE p.key LIKE 'customMaterialPlan:%' ORDER BY json_extract(p.value,'$.lag'),json_extract(p.value,'$.year') DESC,json_extract(p.value,'$.createdAt')");
 const forecast=includeForecast?await probabilityForecastState():null;
 return rows.map(r=>{const plan=JSON.parse(r.plan),stats=r.stats?JSON.parse(r.stats):null;if(stats&&stats.latestWin===undefined)stats.latestWin=customMaterialStats(JSON.parse(r.legacyRows||'[]')).latestWin;return {...plan,sourceText:undefined,records:undefined,issueCorrections:undefined,unparsed:undefined,displayName:customMaterialLabel(plan,stats),stats,lastCheckedAt:r.checked||null,...(forecast?{probabilityForecast:forecast.forItem(plan,'custom')}: {})};});
}
export async function customMaterialRankingData(){
 const rows=await list("SELECT p.value AS plan,r.value AS records FROM settings p LEFT JOIN settings r ON r.key='customMaterialRows:'||substr(p.key,length('customMaterialPlan:')+1) WHERE p.key LIKE 'customMaterialPlan:%'");
 return rows.map(row=>{const p=JSON.parse(row.plan);return {plan:{id:p.id,name:p.name,type:p.type,year:p.year,lag:p.lag,declaredCount:p.declaredCount,deletedAt:p.deletedAt},rows:row.records?JSON.parse(row.records).rows:[]};});
}
export async function refreshCustomMaterial(id:string){
 for(let attempt=0;attempt<4;attempt++){
  const plan=await find(id),[before]=await list('SELECT value FROM settings WHERE key=?',rowsKey(id)),previous=before?JSON.parse(before.value):null;
  const [draws,expected,reference]=await Promise.all([list('SELECT * FROM draws WHERE year BETWEEN ? AND ?',plan.year-2,plan.year),setting('expectedDrawPeriods',{}),setting('numberReference:'+plan.year)]);
  const result=buildCustomMaterial(plan,draws,Object.values(expected),reference,previous),value=JSON.stringify(result),serialized=JSON.stringify(plan);
  const saved=before?await run('UPDATE settings SET value=? WHERE key=? AND value=? AND EXISTS(SELECT 1 FROM settings WHERE key=? AND value=?)',value,rowsKey(id),before.value,planKey(id),serialized):await run('INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM settings WHERE key=? AND value=?)',rowsKey(id),value,planKey(id),serialized);
  if(saved.meta.changes)return {plan,...result};
 }
 throw Error('自建资料正在更新，请稍后刷新');
}
export async function refreshCustomMaterials(year?:number){
 const plans=(await customMaterialSummaries()).filter(p=>!year||p.year>=year&&p.year<=year+2);let checked=0;
 for(const plan of plans){await refreshCustomMaterial(plan.id);checked++;}return {checked};
}
export async function customMaterialAutomation(){
 const runtime=await setting('customMaterialScheduleState',{}),plan=customMaterialSchedulePlan(await setting('customMaterialSchedule',{}),runtime);
 return {schedule:plan.schedule,nextRun:plan.nextRun,lastRun:runtime.lastRun||null,lastSuccessAt:runtime.lastSuccessAt||null,checked:runtime.checked||0,added:runtime.added||0,error:runtime.error||null,retryAt:runtime.retryAt||null};
}
export async function saveCustomMaterialSchedule(input:any){
 const {schedule}=customMaterialSchedulePlan(input);await put('customMaterialSchedule',schedule);return customMaterialAutomation();
}
export async function scheduledCustomMaterials(){
 const getPlan=async()=>{const runtime=await setting('customMaterialScheduleState',{});return {runtime,...customMaterialSchedulePlan(await setting('customMaterialSchedule',{}),runtime)};};
 let plan=await getPlan();if(!plan.due)return {skipped:true,nextRun:plan.nextRun};
 const leaseKey='customMaterialScheduleLease',at=Date.now(),lease=String(at+10*60000),claimed=await run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(settings.value AS INTEGER)<=?',leaseKey,lease,at);
 if(!claimed.meta.changes)return {skipped:true,reason:'自建资料正在自动更新'};
 try{
  plan=await getPlan();if(!plan.due)return {skipped:true,nextRun:plan.nextRun};
  let checked=0,added=0;const errors:string[]=[];
  for(const item of await customMaterialSummaries()){
   try{const before=await setting(rowsKey(item.id),{rows:[]}),known=new Set(before.rows.map((row:any)=>row.issue)),result=await refreshCustomMaterial(item.id);checked++;added+=result.rows.filter((row:any)=>!known.has(row.issue)).length;}
   catch(e:any){errors.push(item.name+'：'+e.message);}
  }
  const finished=stamp(),runtime={...plan.runtime,lastRun:finished,checked,added,error:errors.join('；')||null,retryAt:errors.length?new Date(Date.now()+5*60000).toISOString():null,...(!errors.length?{lastSuccessDate:plan.date,lastSuccessAt:finished}:{})};
  await put('customMaterialScheduleState',runtime);
  await run('INSERT INTO jobs(id,name,status,message,count,created_at) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),'自建资料定时更新',errors.length?'error':'success',`北京时间每天 ${plan.schedule.time}：已更新 ${checked} 个自建栏目，新增 ${added} 期资料；开奖结果与正确率已复核${errors.length?'；失败栏目5分钟后重试：'+errors.join('；'):''}`,checked,finished);
  return {checked,added,failed:errors.length,errors,nextRun:(await customMaterialAutomation()).nextRun};
 }finally{await run('UPDATE settings SET value=? WHERE key=? AND value=?','0',leaseKey,lease);}
}
export async function saveCustomMaterial(input:any){
 const value=validateCustomMaterial(input),old=input.id?await find(input.id):null,id=old?.id||crypto.randomUUID();
 const maxima=await list('SELECT year,MAX(CAST(issue AS INTEGER)) AS issue FROM draws WHERE year BETWEEN ? AND ? GROUP BY year',value.year-2,value.year);
 if(!isManualMaterial(value))for(const row of maxima)if(row.issue>annualPeriods(row.year,value.periodCounts))throw Error(`${row.year} 年开奖管理已有第 ${row.issue} 期，请将该年度总期数设为366，避免跨年取期错误`);
 if(old&&input.revision!==old.revision){const error:any=Error('该栏目已被其他页面修改，请重新载入');error.status=409;throw error;}
 if(!old&&(await customMaterialSummaries()).length>=50)throw Error('最多创建50个自建栏目');
 const plan={...value,id,revision:crypto.randomUUID(),createdAt:old?.createdAt||stamp(),updatedAt:stamp()},serialized=JSON.stringify(plan);
 // Archive the preceding rules and generated records before changing a column.
 if(old){
  const [snapshot]=await list('SELECT value FROM settings WHERE key=?',rowsKey(id));
  const results=await db().batch([
   stmt('INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM settings WHERE key=? AND value=?)','customMaterialArchive:'+id+':'+old.revision,JSON.stringify({plan:old,records:snapshot?JSON.parse(snapshot.value):null,archivedAt:stamp()}),planKey(id),JSON.stringify(old)),
   stmt('UPDATE settings SET value=? WHERE key=? AND value=?',serialized,planKey(id),JSON.stringify(old))
  ]);if(!results[1].meta.changes)throw Error('该栏目存在并发修改，请重新载入');
 }else{const saved=await run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',planKey(id),serialized);if(!saved.meta.changes)throw Error('栏目已存在，请重新载入');}
 const result=await refreshCustomMaterial(id);
 await run('INSERT INTO jobs(id,name,status,message,count,created_at) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),'自建资料','success',`「${plan.name}」已保存：${plan.year} 年${isManualMaterial(plan)?(plan.type==='manual-zodiacs'?'手工推荐生肖':plan.type==='manual-numbers'?'手工推荐号码':'手工杀码'):`目标期减 ${plan.lag} 期取冲肖杀号`}，已生成 ${result.rows.length} 期`,result.rows.length,stamp());
 return {plan,stats:result.stats};
}
export async function readCustomMaterials(params=new URLSearchParams()){
 const items=await customMaterialSummaries(true),automation=await customMaterialAutomation(),forecastAutomation=(await probabilityForecastState()).automation,id=params.get('material');if(!id)return {items,automation,forecastAutomation};
 const plan=await find(id),stored=await setting(rowsKey(id),{rows:[],stats:null,lastCheckedAt:null});
 if(stored.stats&&stored.stats.latestWin===undefined)stored.stats.latestWin=customMaterialStats(stored.rows).latestWin;
 const status=params.get('status')||'',from=params.get('from')||'',to=params.get('to')||'',page=Math.max(1,Math.floor(Number(params.get('page'))||1)),pageSize=25;
 if(status&&!['win','loss','pending','review'].includes(status))throw Error('核验筛选无效');
 for(const v of [from,to])if(v&&(!/^\d{1,3}$/.test(v)||+v<1||+v>366))throw Error('筛选期数应为1–366');if(from&&to&&+from>+to)throw Error('开始期数不能大于结束期数');
 const filtered=stored.rows.filter((r:any)=>(!status||r.status===status)&&(!from||+r.issue>=+from)&&(!to||+r.issue<=+to));
 return {items,automation,forecastAutomation,probabilityForecast:items.find(p=>p.id===id)?.probabilityForecast,plan:{...plan,records:undefined},displayName:customMaterialLabel(plan,stored.stats),stats:stored.stats,rows:filtered.slice((page-1)*pageSize,page*pageSize),count:filtered.length,page,pageSize,lastCheckedAt:stored.lastCheckedAt};
}
export async function customCombinationData(ids:string[],year:number){
 const materials=[],records=[];const profile=await setting('numberReference:'+year),draws=await list('SELECT * FROM draws WHERE year BETWEEN ? AND ?',year-2,year),expected=await setting('expectedDrawPeriods',{}),resolveZodiacs=periodZodiacResolver(year,profile,draws,Object.values(expected));
 for(const id of [...new Set(ids)]){
  const plan=await setting(planKey(id));if(!plan)continue;const pack=await setting(rowsKey(id),{rows:[]}),kind=plan.type==='manual-zodiacs'?'生肖':plan.type==='manual-numbers'?'号码':plan.type==='manual-kill'?'杀号码':'杀肖',ruleKey=materialRuleKey(plan);
  materials.push({id:plan.id,name:plan.name,year:plan.year,kind,ruleKey});
  if(plan.year!==year)continue;
  for(const row of pack.rows){
   const selectedValues=plan.type==='manual-zodiacs'?row.recommendedZodiacs||[]:row.killNumbers,valid=isManualMaterial(plan)?row.valid&&selectedValues.length>0:!!row.killZodiac,values=isManualMaterial(plan)?selectedValues:row.killZodiac?[row.killZodiac]:[],raw=isManualMaterial(plan)?row.rawLines.map((r:any)=>r.raw).join('\n'):`${row.issue}期：绝杀一肖【${row.killZodiac||'待补'}】\n依据：${row.sourceYear}年第${row.sourceIssue}期 ${row.sourceZodiac||'待补'}${row.sourceNumber||''}\n对应号码：${row.killNumbers.join(' ')}`;
   const mapping=resolveZodiacs(row.issue),zodiacs=mapping?.zodiacs;
   const parsed={valid,values,warnings:valid?[]:[row.reason],...(['生肖','杀肖'].includes(kind)&&zodiacs?{sourceRules:{zodiacs,mappingOrigin:mapping.origin,mappingProvenance:mapping.provenance}}:{})},recordKey=JSON.stringify([ruleKey,row.issue,row.basisKey,selectedValues,parsed.sourceRules||null]);
   records.push({id:'custom:'+id+':'+row.issue,materialId:id,year,issue:row.issue,kind,raw,parsed,recordKey,first_seen:row.generatedAt||row.firstSeen,wasBacktest:row.wasBacktest,historical:row.mode!=='forecast'});
  }
 }
 return {materials,records};
}
