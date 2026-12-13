import {baseKind} from './number-attributes.mjs';

export const SCORE15_VERSION=1;
export const SCORE15_COUNT=15;
const ALL=Array.from({length:49},(_,i)=>i+1);

export function validateScore15Options(input){
 const value=input===undefined?{}:input;
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('评分15码设置无效');
 const version=value.version===undefined?SCORE15_VERSION:value.version;
 if(version!==SCORE15_VERSION)throw Error('评分15码仅支持版本1');
 if(value.count!==undefined&&value.count!==SCORE15_COUNT)throw Error('评分结果固定为15个号码');
 const minimumSources=value.minimumSources===undefined?3:value.minimumSources;
 if(!Number.isInteger(minimumSources)||minimumSources<1||minimumSources>60)throw Error('有效评分来源下限须为1–60的整数');
 const missingPolicy=value.missingPolicy===undefined?'available':value.missingPolicy;
 if(!['available','strict'].includes(missingPolicy))throw Error('请选择有效的评分缺项策略');
 return {version,minimumSources,missingPolicy};
}

export function scoringCategory(kind,originalValues=[]){
 const category=baseKind(kind);
 if(category!=='号码')return category;
 if(kind.startsWith('杀'))return '杀号码';
 const count=kind==='15码'?15:kind==='36码'?36:originalValues.length;
 return '推荐号码:'+(count===15?'15':count===36?'36':'other');
}

// Each contributor is already resolved using the same first-archive and
// numberAttribute expansion as the intersection algorithm. The hard base never
// supplies a vote; scores are research rankings, not predicted probabilities.
export function scoreFifteen(baseNumbers,contributors,options){
 const scoring=validateScore15Options(options),pool=[...new Set(baseNumbers)].sort((a,b)=>a-b);
 if(pool.some(n=>!Number.isInteger(n)||n<1||n>49))throw Error('评分基础号码只能是01–49的整数');
 const accepted=[],annotations=[],groups=new Map(),identities=new Set();
 let skippedSources=0,deduplicatedSources=0;
 for(const contributor of contributors){
  const matched=new Set(contributor.matched),support=ALL.filter(n=>contributor.mode==='exclude'?!matched.has(n):matched.has(n));
  const group=scoringCategory(contributor.kind,contributor.originalValues),key=support.join(',');
  if(!support.length||support.length===49){
   skippedSources++;annotations.push({...contributor,group,supportNumbers:support,status:'skipped',skipReason:'支持集合为空或覆盖全部49码，不提供区分信息'});continue;
  }
  if(identities.has(contributor.identity)){
   deduplicatedSources++;annotations.push({...contributor,group,supportNumbers:support,status:'deduplicated',skipReason:'同一来源仅计首条有效评分，后续重复条件不加票'});continue;
  }
  identities.add(contributor.identity);
  if(!groups.has(group))groups.set(group,new Map());
  const members=groups.get(group);
  if(members.has(key)){
   deduplicatedSources++;annotations.push({...contributor,group,supportNumbers:support,status:'deduplicated',skipReason:'同类相同支持集合已计分，不重复加票'});continue;
  }
  const entry={...contributor,group,supportNumbers:support,supportSet:new Set(support)};
  members.set(key,entry);accepted.push(entry);annotations.push({...contributor,group,supportNumbers:support,status:'complete'});
 }
 const errors=[];
 if(pool.length<SCORE15_COUNT)errors.push('基础号码池只有'+pool.length+'个号码，评分15码至少需要15个');
 if(accepted.length<scoring.minimumSources)errors.push('有效去重评分来源只有'+accepted.length+'项，至少需要'+scoring.minimumSources+'项（基础号码池不计评分来源）');
 const orderedGroups=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([,members])=>[...members].sort(([a],[b])=>a.localeCompare(b)).map(([,entry])=>entry));
 const details=pool.map(number=>{
  let score=0,supportCount=0;
  for(const members of orderedGroups){
   let sum=0;
   for(const entry of members){const p=entry.supportNumbers.length/49,hit=entry.supportSet.has(number);if(hit)supportCount++;sum+=((hit?1:0)-p)/Math.sqrt(p*(1-p));}
   score+=sum/members.length;
  }
  // Ignore sub-picounit accumulation noise when mathematically tied groups
  // arrive through different arithmetic orders. The rule is versioned and fixed.
  return {number,score:Number(score.toFixed(12)),supportCount,opposeCount:accepted.length-supportCount,selected:false};
 }).sort((a,b)=>b.score-a.score||a.number-b.number);
 const numbers=errors.length?[]:details.slice(0,SCORE15_COUNT).map(row=>row.number).sort((a,b)=>a-b),selected=new Set(numbers);
 return {numbers,scoreDetails:details.map(row=>({...row,selected:selected.has(row.number)})),annotations,errors,
  scoringSummary:{includedSources:accepted.length,skippedSources,deduplicatedSources,groupCount:groups.size,sourceIds:[...new Set(accepted.map(c=>c.sourceId).filter(Boolean))],customMaterialIds:[...new Set(accepted.map(c=>c.customMaterialId).filter(Boolean))]}};
}
