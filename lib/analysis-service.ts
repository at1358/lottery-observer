import {list} from './db';
import {customCombinationData} from './custom-material-service';
import {rulesWithReference,validateReferenceYear} from './number-reference.mjs';
import {comparePlans,rankArchives,researchPlan} from './analysis.mjs';
import {collectedSourceIds} from './combination-periods.mjs';

async function catalog(year:number){
 const sources=await list('SELECT id,name,kind,year FROM sources WHERE deleted_batch IS NULL AND year=? ORDER BY sort_order,created_at',year);
 const custom=await list("SELECT json_extract(value,'$.id') id,json_extract(value,'$.name') name,json_extract(value,'$.type') type FROM settings WHERE key LIKE 'customMaterialPlan:%' AND json_extract(value,'$.year')=? AND json_extract(value,'$.deletedAt') IS NULL",year);
 const plans=(await list("SELECT value FROM settings WHERE key LIKE 'combinationPlan:%' AND json_extract(value,'$.year')=? AND json_extract(value,'$.deletedAt') IS NULL ORDER BY json_extract(value,'$.name')",year)).map(r=>JSON.parse(r.value));
 return {sources,custom,plans};
}
async function evidence(year:number,sources:{id:string}[],ranking:boolean){
 const draws=await list('SELECT year,issue,number,zodiac,element,drawn_at,draw_date FROM draws WHERE year=? ORDER BY issue',year);
 const periods=await list('SELECT source_id,issue,status,deadline_at FROM collection_periods WHERE year=? AND deleted_batch IS NULL',year);
 const settings=Object.fromEntries((await list("SELECT key,value FROM settings WHERE key IN ('rules',?)",'numberReference:'+year)).map(r=>[r.key,JSON.parse(r.value)]));
 const rules=rulesWithReference(settings.rules?.years?.[year]||{},settings['numberReference:'+year]);
 const ids=sources.map(s=>s.id);
 const edits=ranking?"LEFT JOIN (SELECT prediction_id,COUNT(*) n FROM revisions WHERE change_type='prediction' AND json_valid(metadata) AND json_extract(metadata,'$.afterDraw')=1 GROUP BY prediction_id) changes ON changes.prediction_id=p.id":"";
 const predictions=ids.length?await list(`SELECT p.id,p.source_id,p.year,p.issue,p.kind,p.parsed,p.raw,p.first_seen,p.historical,p.changed,
  p.first_complete_parsed,p.first_complete_raw,p.first_complete_kind,p.first_complete_seen_at,${ranking?"changes.n":"0"} AS edits
  FROM predictions p ${edits} WHERE p.year=? AND p.deleted_batch IS NULL AND p.source_id IN (SELECT value FROM json_each(?))`,year,JSON.stringify(ids)):[];
 return {year,draws,sources,periods,rules,predictions};
}

export async function readAnalysis(params:URLSearchParams){
 const years=(await list('SELECT DISTINCT year FROM draws ORDER BY year DESC')).map(r=>r.year);
 const year=validateReferenceYear(params.get('year')||years[0]||new Date().getFullYear());
 if(!years.includes(year))years.unshift(year);
 const {sources,custom,plans}=await catalog(year);
 if(params.get('mode')==='ranking'){
  const data=await evidence(year,sources,true);
  return {year,years,latest:data.draws.at(-1)?.issue,ranking:rankArchives(data)};
 }
 const killingSources=new Set(sources.filter(s=>s.kind?.startsWith('杀')).map(s=>s.id));
 const killingMaterials=new Set(custom.filter(c=>!['manual-numbers','manual-zodiacs'].includes(c.type)).map(c=>c.id));
 function isExclusion(step:{mode:string,type:string,sourceId:string,materialId:string,kind:string}){
  if(step.mode!=='auto')return step.mode==='exclude';
  if(step.type==='source')return killingSources.has(step.sourceId);
  if(step.type==='custom')return killingMaterials.has(step.materialId);
  return step.kind?.startsWith('杀');
 }
 return {year,years,sources,custom,plans:plans.map(p=>({id:p.id,name:p.name,algorithm:p.algorithm,
  hasExclusions:p.algorithm!=='score15'&&p.steps.some(isExclusion)}))};
}

export async function backtest(input:Record<string,unknown>){
 const year=validateReferenceYear(input.year),{sources,custom,plans}=await catalog(year);
 const ids=input.compare||[];
 if(!Array.isArray(ids)||ids.length>6)throw Error('每次最多选择 6 个对照方案');
 function stored(id:string){
  const found=plans.find(p=>p.id===id);
  if(!found)throw Error('组合已删除或年份不一致，请刷新');
  return researchPlan(found,year);
 }
 if(input.planId&&typeof input.planId!=='string')throw Error('组合编号无效');
 const primary=typeof input.planId==='string'&&input.planId?stored(input.planId):researchPlan(input.plan,year);
 const variants=[primary,...[...new Set<string>(ids)].filter(id=>id!==input.planId).map(stored)];
 const sourceIds=new Set(variants.flatMap(p=>collectedSourceIds(p)));
 const customIds=new Set<string>();
 for(const p of variants){
  if(p.baseMode==='custom'&&p.baseCustomMaterialId)customIds.add(p.baseCustomMaterialId);
  for(const step of p.steps)if(step.type==='custom'&&'materialId' in step)customIds.add(step.materialId);
 }
 const included=sources.filter(s=>sourceIds.has(s.id));
 if(included.length!==sourceIds.size||[...customIds].some(id=>!custom.some(c=>c.id===id)))throw Error('方案引用的栏目已删除或年份不一致，请检查条件');
 const data=await evidence(year,included,false);
 const records=customIds.size?await customCombinationData([...customIds],year):{};
 return comparePlans({...data,...records},input,variants);
}
