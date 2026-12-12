import {list,run} from './db';
import {customMaterialRankingData} from './custom-material-service';
import {buildZodiacRankingHistory,validateZodiacRankingPlan} from './ranking-zodiac.mjs';
import {requireTenantPoint} from './tenant-access';

const key='rankingZodiacPlans';
type Plan={id:string;name:string;year:number;count:number;position?:'top'|'bottom';createdAt:string};
type Settings={revision:string;plans:Plan[]};
async function readSettings(){
 const [row]=await list('SELECT value FROM settings WHERE key=?',key);
 return {row,value:(row?JSON.parse(row.value):{revision:'',plans:[]}) as Settings};
}
async function writeSettings(input:{revision?:string},change:(plans:Plan[])=>Plan[]){
 requireTenantPoint('ranking.edit');
 const {row,value}=await readSettings();
 if(input.revision!==value.revision)throw Object.assign(Error('统计方案已被修改，请刷新后重试'),{status:409});
 const next={revision:crypto.randomUUID(),plans:change(value.plans)},json=JSON.stringify(next);
 const result=row?await run('UPDATE settings SET value=? WHERE key=? AND value=?',json,key,row.value):await run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',key,json);
 if(!result.meta.changes)throw Object.assign(Error('统计方案已被修改，请刷新后重试'),{status:409});
 return next;
}
export async function saveZodiacRanking(input:{id?:string;revision?:string;name:string;year:number;count:number;position?:'top'|'bottom'}){
 const id=input.id||crypto.randomUUID();
 const value=await writeSettings(input,plans=>{
  const old=plans.find(plan=>plan.id===id);
  if(input.id&&!old)throw Object.assign(Error('统计方案不存在'),{status:404});
  if(!old&&plans.length>=20)throw Error('最多创建20个杀肖统计方案');
  const config=validateZodiacRankingPlan({...input,position:input.position===undefined?old?.position:input.position});
  const plan={...config,id,createdAt:old?.createdAt||new Date().toISOString()};
  return old?plans.map(item=>item.id===id?plan:item):[...plans,plan];
 });
 return {id,revision:value.revision};
}
export async function deleteZodiacRanking(input:{id:string;revision?:string}){
 const value=await writeSettings(input,plans=>{
  if(!plans.some(plan=>plan.id===input.id))throw Object.assign(Error('统计方案不存在'),{status:404});
  return plans.filter(plan=>plan.id!==input.id);
 });return {deleted:true,revision:value.revision};
}
export async function readZodiacRanking(query:URLSearchParams){
 // The GET route checks ranking.view. requireTenantPoint is the mutation /
 // external-action guard and deliberately rejects all GET requests.
 const {value}=await readSettings(),id=query.get('plan'),plan=id?value.plans.find(p=>p.id===id):value.plans[0];
 if(id&&!plan)throw Object.assign(Error('统计方案不存在'),{status:404});
 if(!plan)return {plans:value.plans,revision:value.revision,result:null};
 const status=query.get('status')||'',page=Number(query.get('page')||1),pageSize=25;
 if(!['','win','loss','review','pending'].includes(status))throw Error('核验筛选无效');
 if(!Number.isInteger(page)||page<1||page>10000)throw Error('页码无效');
 const [materials,draws,settings]=await Promise.all([customMaterialRankingData(),list('SELECT * FROM draws WHERE year=?',plan.year),list('SELECT key,value FROM settings WHERE key IN (?,?)','expectedDrawPeriods','rankingSummarySelection')]);
 const values=new Map(settings.map(row=>[row.key,JSON.parse(row.value)]));
 const result=buildZodiacRankingHistory({plan,materials,draws,expected:values.get('expectedDrawPeriods')||{},selection:values.get('rankingSummarySelection')||{}});
 const filtered=result.rows.filter(row=>!status||row.status===status),pages=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pages);
 return {plans:value.plans,revision:value.revision,result:{...result,rows:filtered.slice((current-1)*pageSize,current*pageSize),count:filtered.length,page:current,pageSize}};
}
