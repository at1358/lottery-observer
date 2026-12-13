import {KINDS,parsePrediction} from './domain.mjs';
import {numberList,validateReferenceYear} from './number-reference.mjs';
import {numberAttribute,baseKind} from './number-attributes.mjs';
import {sourceDefinitions} from './source-rules.mjs';
import {effectivePrediction} from './complete-prediction.mjs';
import {validateScore15Options,scoreFifteen} from './combination-score.mjs';
export const ALL_NUMBERS=Array.from({length:49},(_,i)=>i+1);
export const COMBINATION_MANUAL_KINDS=['号码','尾数','头数','生肖','五行','杀段','杀门','单双','半头','波色','合数','合数单双','季节','生肖属性'];
const time=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value||'');
export function validateCombination(input){
 const name=String(input.name||'').trim(),year=validateReferenceYear(input.year);if(!name||name.length>80)throw Error('组合名称须为1–80字');
 if(input.algorithm!==undefined&&input.algorithm!=='score15')throw Error('组合算法无效');
 const score15=input.algorithm==='score15',scoring=score15?validateScore15Options(input.scoring):null;
 if(score15&&input.count!==undefined&&input.count!==15)throw Error('评分结果固定为15个号码');
 const quick=input.workspace==='quick';if(input.workspace!==undefined&&!quick)throw Error('计算菜单无效');
 const quickScope=input.quickScope||'latest';if(quick&&!['latest','available'].includes(quickScope))throw Error('请选择快速计算范围');
 const selection=value=>{if(value===undefined||value==='original')return {};if(value!=='complement'||!quick)throw Error('缺少号码或生肖仅可在快速计算中选择');return {selection:value};};
 const baseMode=input.baseMode||(input.baseCustomMaterialId?'custom':input.baseSourceId?'source':(Array.isArray(input.baseNumbers)?input.baseNumbers.length:String(input.baseNumbers||'').trim())?'manual':'all');if(!['all','source','custom','manual'].includes(baseMode))throw Error('请选择基础号码池');
 const base=baseMode==='manual'?numberList(input.baseNumbers||[]):[],baseSourceId=baseMode==='source'?String(input.baseSourceId||''):'',baseCustomMaterialId=baseMode==='custom'?String(input.baseCustomMaterialId||''):'';
 if(baseMode==='manual'&&!base.length)throw Error('请填写一组基础号码');if(baseMode==='source'&&(!baseSourceId||baseSourceId.length>100))throw Error('请选择基础号码资料');
 if(baseMode==='custom'&&!/^[a-f0-9-]{36}$/.test(baseCustomMaterialId))throw Error('请选择自建推荐号码资料');
 const steps=input.steps,maxSteps=score15?60:30;if(!Array.isArray(steps)||steps.length>maxSteps||!steps.length&&baseMode==='all')throw Error('请选择基础资料或至少一项排除条件，最多'+maxSteps+'项');
 const values=steps.map((step,index)=>{
  if(!['source','manual','custom'].includes(step.type)||!['auto','include','exclude'].includes(step.mode))throw Error('第'+(index+1)+'项组合条件无效');
  if(step.type==='source'){if(!step.sourceId||String(step.sourceId).length>100)throw Error('请选择采集栏目');return {type:'source',sourceId:String(step.sourceId),mode:step.mode,...selection(step.selection)};}
  if(step.type==='custom'){if(!/^[a-f0-9-]{36}$/.test(String(step.materialId||'')))throw Error('请选择自建资料栏目');return {type:'custom',materialId:String(step.materialId),mode:step.mode,...selection(step.selection)};}
  if(!COMBINATION_MANUAL_KINDS.includes(step.kind))throw Error('请选择支持的手工条件类型');
  const raw=String(step.values||'').trim();if(raw.length>300)throw Error('手工条件过长');const parsed=manualValues(step.kind,raw);if(!parsed.valid)throw Error('第'+(index+1)+'项：'+parsed.warnings.join('；'));
  return {type:'manual',kind:step.kind,values:raw,mode:step.mode,...selection(step.selection)};
 });
 const calc={enabled:input.calculation?.enabled===true,mode:input.calculation?.mode||'daily',time:input.calculation?.time||'19:00',interval:Number(input.calculation?.interval||120),refreshSources:input.calculation?.refreshSources!==false};
 const push={enabled:input.push?.enabled===true,time:input.push?.time||'19:05'};
 const cutoff=input.cutoff||'21:35';if(!time(calc.time)||!time(push.time)||!time(cutoff)||!['daily','interval'].includes(calc.mode)||!Number.isInteger(calc.interval)||calc.interval<5||calc.interval>10080)throw Error('计算或推送时间无效；间隔至少5分钟');
 if(calc.enabled&&calc.mode==='daily'&&calc.time>=cutoff||push.enabled&&push.time>=cutoff)throw Error('自动计算和推送时间须早于开奖前截止时间');
 const targetMode=input.targetMode||'upcoming';if(!['upcoming','latest','fixed','common'].includes(targetMode))throw Error('期数选择方式无效');
 const historyScope=input.historyScope||'all';if(!['all','collected-common'].includes(historyScope))throw Error('请选择有效的历史计算期数范围');
 const fixedIssue=String(Number(input.fixedIssue||1)).padStart(3,'0');if(!/^\d{3}$/.test(fixedIssue)||+fixedIssue<1||+fixedIssue>366)throw Error('固定期数应为001–366');
 const baseSelection=selection(input.baseSelection);if(baseSelection.selection&&!['source','custom'].includes(baseMode))throw Error('缺少号码基础池须选择号码资料');
 return {name,year,baseMode,baseSourceId,...baseMode==='custom'?{baseCustomMaterialId}:{},baseNumbers:base,steps:values,calculation:calc,push,cutoff,targetMode,historyScope,fixedIssue,...quick?{workspace:'quick',quickScope}:{},...baseSelection.selection?{baseSelection:baseSelection.selection}:{},...score15?{algorithm:'score15',scoring}:{}};
}
export function combinationValues(kind,values,selection){
 if(selection!=='complement')return values;
 const category=baseKind(kind),universe=category==='号码'?ALL_NUMBERS:category==='生肖'?[...'鼠牛虎兔龙蛇马羊猴鸡狗猪']:null;
 if(!universe)throw Error('使用缺少项仅支持号码或生肖资料，请改为使用原资料');
 if(!values?.length||values.some(v=>!universe.includes(v)))throw Error('原资料号码或生肖不完整，不能计算缺少项');
 return universe.filter(v=>!values.includes(v));
}
export function manualValues(kind,raw){
 if(kind==='号码'){try{const values=numberList(raw);return {values,valid:values.length>0,warnings:values.length?[]:['请填写01–49号码']};}catch(e){return {values:[],valid:false,warnings:[e.message]};}}
 return parsePrediction('001期【'+raw+'】',kind);
}
/** @param {any} plan @param {any} context */
export function computeCombination(plan,context){
 const {year,issue,predictions,sources,rules={},failures=[],customMaterials=[],customRecords=[]}=context;
 if(Number(year)!==plan.year)throw Error('计算年份与组合年份不一致');
 const period=String(Number(issue)).padStart(3,'0');if(!/^\d{3}$/.test(period)||+period<1||+period>366)throw Error('请选择有效的计算期数');
 const score15=plan.algorithm==='score15',scoring=score15?validateScore15Options(plan.scoring):null;
 let remaining=[...(plan.baseNumbers.length?plan.baseNumbers:ALL_NUMBERS)],baseNumbers=[...remaining];const trace=[],errors=[],warnings=[],contributors=[];
 const steps=plan.baseMode==='source'?[{type:'source',sourceId:plan.baseSourceId,mode:'include',role:'base',selection:plan.baseSelection},...plan.steps]:plan.baseMode==='custom'?[{type:'custom',materialId:plan.baseCustomMaterialId,mode:'include',role:'base',selection:plan.baseSelection},...plan.steps]:plan.steps;
 for(let index=0;index<steps.length;index++){
  const step=steps[index],custom=step.type==='custom',source=custom?customMaterials.find(s=>s.id===step.materialId):step.type==='source'?sources.find(s=>s.id===step.sourceId):null;
  const row=effectivePrediction(custom?customRecords.find(p=>p.materialId===step.materialId&&p.year===year&&p.issue===period):step.type==='source'?predictions.find(p=>p.source_id===step.sourceId&&p.year===year&&p.issue===period):null);
  const label=step.role==='base'?'基础号码 · '+(source?.name||(custom?'已删除的自建资料':'已删除的采集栏目')):step.type==='manual'?'手工条件 '+(index+1):source?.name||(custom?'已删除的自建资料':'已删除的采集栏目');
  let error=null,kind=row?.kind||source?.kind||step.kind,parsed,hardError=false;
  if(custom){
   if(!source)error='自建资料栏目已删除或不存在';else if(source.year!==year)error='自建资料年份与组合年份不一致';else if(!row)error=`缺少 ${year} 年第 ${period} 期自建资料，不使用其他期数替代`;else{parsed=row.parsed;if(!parsed?.valid)error=parsed?.warnings?.join('；')||'自建资料缺少完整计算依据';}
   if(!error&&kind==='杀肖'&&context.draw?.zodiac){const actual=numberAttribute(kind,context.draw.number,rules,parsed.sourceRules||{});if(actual.value&&actual.value!==context.draw.zodiac)error='当期生肖号码对照与开奖管理不一致，缺少适用的完整对照；本期不计入正确率';}
  }else if(step.type==='source'){
   if(!source||source.deleted_batch)error='采集栏目已删除或不存在';
   else if(!row||row.deleted_batch)error=`缺少 ${year} 年第 ${period} 期资料，不使用其他期数替代`;
   else if(failures.some(f=>f.source_id===source.id&&f.year===year&&f.issue===period))error='该期已被记录为采集失败';
   else{try{parsed=typeof row.parsed==='string'?JSON.parse(row.parsed):row.parsed;}catch{}if(!parsed?.valid)error=parsed?.warnings?.join('；')||'该期资料解析不完整';
    else if(source.year===undefined||source.year===year){const definition=sourceDefinitions(row.raw||'');if(definition.entries.length)parsed={...parsed,sourceRules:{...definition.rules,definitions:definition.entries.map(({index,...entry})=>entry),warnings:definition.warnings,capturedAt:row.first_seen,origin:'首次采集原文内对照',...parsed.sourceRules}};}
   }
  }else parsed=manualValues(kind,step.values);
  if(score15&&step.type!=='manual'&&(!source||source.deleted_batch||source.deletedAt||source.year!==undefined&&source.year!==year)){error=!source||source.deleted_batch||source.deletedAt?'采集或自建栏目已删除或不存在':'栏目年份与组合年份不一致';hardError=true;}
  if(!error&&(!parsed?.valid||!KINDS.includes(kind)))error='组合条件无法识别';
  if(score15&&(!KINDS.includes(kind)||step.type==='manual'&&!parsed?.valid))hardError=true;
  if(!error&&step.role==='base'&&!['号码','15码','24码','36码'].includes(kind))error='基础资料请选择推荐号码类栏目，例如15码、30码或36码';
  let values=parsed?.values||[];if(!error){try{values=combinationValues(kind,values,step.selection);}catch(e){error=e.message;}}
  const mode=step.mode==='auto'?(kind?.startsWith('杀')?'exclude':'include'):step.mode;
  const before=[...remaining],matched=[],origins=new Set();
  if(!error){for(const n of ALL_NUMBERS){const actual=numberAttribute(kind,n,rules,parsed.sourceRules||{});origins.add(actual.origin);if(actual.value===undefined||actual.value===null){error='缺少完整的'+kind+'号码对照（'+actual.origin+'）';break;}const hit=Array.isArray(actual.value)?values.some(v=>actual.value.includes(v)):values.includes(actual.value);if(hit)matched.push(n);}}
  const isScore=score15&&step.role!=='base',skipError=isScore&&error&&!hardError&&scoring.missingPolicy==='available';
  if(error){if(skipError)warnings.push(label+'：已跳过；'+error);else errors.push(label+'：'+error);}else if(!isScore){const match=new Set(matched);remaining=remaining.filter(n=>mode==='include'?match.has(n):!match.has(n));}
  if(step.role==='base')baseNumbers=error?[]:[...remaining];
  trace.push({index:index+1,role:step.role||'condition',label,sourceId:custom?null:source?.id||null,predictionId:custom?null:row?.id||null,...(custom?{customMaterialId:step.materialId,customRecordKey:row?.recordKey||null}:{}),kind,mode,values,...step.selection==='complement'?{selection:'complement',inputValues:parsed?.values||[]}: {},raw:row?.raw||step.values,sourceRules:parsed?.sourceRules||null,firstSeen:row?.first_seen||null,status:error?(skipError?'skipped':'blocked'):'complete',error,origin:[...origins].join(' / '),matched,before,remaining:[...remaining],removed:before.filter(n=>!remaining.includes(n)),...score15?{effect:step.role==='base'?'base':'score'}:{}});
  if(isScore&&!error){
   const identity=custom?'custom:'+step.materialId:step.type==='source'?'source:'+step.sourceId:'manual:'+JSON.stringify({kind,values:[...(parsed?.values||[])].sort((a,b)=>String(a).localeCompare(String(b))),mode,selection:step.selection||'original'});
   contributors.push({identity,traceIndex:index,sourceId:custom?null:source?.id||null,customMaterialId:custom?step.materialId:null,label,kind,originalValues:parsed?.values||[],mode,matched});
  }
 }
 if(score15){
  const scored=scoreFifteen(baseNumbers,contributors,scoring);
  for(const annotation of scored.annotations){const row=trace[annotation.traceIndex];row.status=annotation.status;row.scoringGroup=annotation.group;row.supportNumbers=annotation.supportNumbers;if(annotation.skipReason){row.skipReason=annotation.skipReason;warnings.push(row.label+'：'+annotation.skipReason);}}
  errors.push(...scored.errors);const complete=!errors.length,summary={...scored.scoringSummary,skippedSources:scored.scoringSummary.skippedSources+trace.filter(t=>t.effect==='score'&&t.status==='skipped'&&t.error).length};
  return {year,issue:period,status:complete?'complete':'blocked',errors,baseMode:plan.baseMode||'all',baseNumbers,numbers:complete?scored.numbers:[],partialNumbers:[...remaining],trace,total:complete?15:null,algorithm:'score15',scoringVersion:1,scoreDetails:scored.scoreDetails.map(row=>({...row,selected:complete&&row.selected})),scoringSummary:summary,warnings:[...warnings,'标准化评分只用于候选排序，不代表命中概率或收益保证；杀码为反向支持评分，不是一票否决']};
 }
 return {year,issue:period,status:errors.length?'blocked':'complete',errors,baseMode:plan.baseMode||'all',baseNumbers,numbers:errors.length?[]:remaining,partialNumbers:remaining,trace,total:errors.length?null:remaining.length};
}
export function combinationMessage(plan,result){
 if(result.status!=='complete'){
  const header=`组合计算未完成：${plan.name}\n${result.issue?result.year+' 年第 '+result.issue+' 期':result.year+' 年 · 期数待确认'}${result.notificationHistory?'（历史失败记录）':''}\n本次没有生成可推送的完整计算结果。\n失败或未计算原因：\n`;
  const reasons=[...new Set(result.errors?.length?result.errors:['本期尚无完整计算记录'])],encoder=new TextEncoder();let content=header,shown=0;
  for(const reason of reasons){const line=(shown+1)+'. '+String(reason).replace(/\s+/g,' ').slice(0,140)+'\n';if(encoder.encode(content+line).length>1700)break;content+=line;shown++;}
  if(shown<reasons.length)content+=`另有 ${reasons.length-shown} 项原因，请在系统查看完整记录。\n`;
  return content+`记录时间：${new Date(result.notificationAt||result.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}\n资料补齐后可重新计算并推送完整结果。`;
 }
 const pad=n=>String(n).padStart(2,'0');
 if(result.algorithm==='score15'){
  const summary=result.scoringSummary||{},header=`组合评分15码：${plan.name}\n${result.year} 年第 ${result.issue} 期\n基础号码池 ${result.baseNumbers.length} 个\n研究候选 ${result.numbers.length} 个：${result.numbers.map(pad).join(' ')}\n有效评分来源 ${summary.includedSources||0} 项，分组 ${summary.groupCount||0} 类；跳过 ${summary.skippedSources||0} 项，去重 ${summary.deduplicatedSources||0} 项\n`,ending=`标准化评分用于排序，不是命中概率；杀码按反向支持评分，不是一票否决。\n计算时间：${new Date(result.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}`;
  const encoder=new TextEncoder();let content=header,shown=0;
  for(const item of result.trace){const line=`${item.index}. ${item.label}：${item.effect==='base'?'基础保留':item.status==='skipped'?'跳过':item.status==='deduplicated'?'重复去重':item.mode==='exclude'?'反向支持评分':'支持评分'}\n`;if(encoder.encode(content+line+ending).length>1750)break;content+=line;shown++;}
  if(shown<result.trace.length)content+=`另有 ${result.trace.length-shown} 项详情请在系统查看。\n`;
  return content+ending;
 }
 return `组合计算结果：${plan.name}\n${result.year} 年第 ${result.issue} 期\n基础号码池 ${result.baseNumbers.length} 个\n剩余候选 ${result.numbers.length} 个：${result.numbers.length?result.numbers.map(pad).join(' '):'无共同剩余号码'}\n`+result.trace.map(t=>`${t.index}. ${t.label}：${t.mode==='exclude'?'排除':'保留'}${t.selection==='complement'?'原资料缺少的':''} ${t.values.join('、')}，剩余${t.remaining.length}个`).join('\n')+`\n计算时间：${new Date(result.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}\n按所选资料筛选的候选号码`;
}
