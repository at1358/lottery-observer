import {ZODIACS} from './number-reference.mjs';
import {buildRankingSummary,compareZodiacRanking} from './ranking-summary.mjs';
import {rankingSelection} from './ranking-selection.mjs';

const issueText=n=>String(Number(n)).padStart(3,'0');
const issueNumber=n=>/^\d{1,3}$/.test(String(n))&&+n>=1&&+n<=366?+n:0;
const validDraw=row=>Number.isInteger(row?.number)&&row.number>=1&&row.number<=49;
export function validateZodiacRankingPlan(input){
 const year=Number(input.year),count=Number(input.count),position=input.position===undefined?'bottom':input.position,name=String(input.name||`${position==='top'?'头部':'底部'}${count}栏 · 杀肖统计`).trim();
 if(!Number.isInteger(year)||year<2000||year>2100)throw Error('统计年份应为2000–2100');
 if(!['top','bottom'].includes(position))throw Error('选取位置应为头部或底部');
 if(!Number.isInteger(count)||count<1||count>12)throw Error('栏目数量应为1–12的整数');
 if(!name||name.length>60)throw Error('统计名称应为1–60字');
 return {name,year,count,position};
}
function combinedNumbers(selected){
 const byZodiac=new Map(),owner=new Map();
 for(const item of selected){
  const values=item.killNumbers;
  if(!Array.isArray(values)||![4,5].includes(values.length)||new Set(values).size!==values.length||values.some(n=>!Number.isInteger(n)||n<1||n>49))return null;
  const sorted=[...values].sort((a,b)=>a-b),old=byZodiac.get(item.killZodiac);
  if(old&&JSON.stringify(old)!==JSON.stringify(sorted))return null;
  for(const number of sorted){if(owner.has(number)&&owner.get(number)!==item.killZodiac)return null;owner.set(number,item.killZodiac);}
  byZodiac.set(item.killZodiac,sorted);
 }
 return [...owner.keys()].sort((a,b)=>a-b);
}
/** Reconstruct each ranking before its target draw. Never rank using target/future verdicts.
 * Historical rows are backtests under the current membership/rules, not claimed snapshots.
 * @param {{plan: object, materials?: any[], draws?: any[], expected?: object, selection?: object, at?: number}} input
 */
export function buildZodiacRankingHistory({plan,materials=[],draws=[],expected={},selection={},at=Date.now()}){
 const config=validateZodiacRankingPlan(plan),{year,count,position}=config;
 const summary=buildRankingSummary({materials,draws,expected,year,selection,at}),cutoff=Number(summary.period.issue)||0;
 const excluded=new Set(rankingSelection(selection).excluded.zodiacs);
 const columns=materials.filter(({plan:p})=>+p.year===year&&!p.deletedAt&&(!p.type||p.type==='lag-zodiac')&&!excluded.has('custom:'+p.id)).map(({plan:p,rows=[]})=>({
  id:p.id,name:p.name,lag:p.lag,stats:{win:0,loss:0,settled:0,rate:null,currentStreak:0},
  rows:new Map(rows.filter(r=>+r.year===year&&issueNumber(r.issue)).map(r=>[+r.issue,r])),verdicts:new Map(),
 }));
 const actuals=new Map(draws.filter(d=>+d.year===year&&issueNumber(d.issue)&&validDraw(d)).map(d=>[+d.issue,d]));
 const lastDraw=Math.max(0,...[...actuals.keys()].filter(n=>n<=cutoff));
 let through=0;const rows=[];
 for(let n=1;n<=cutoff;n++){
  const ordered=[...columns].sort(compareZodiacRanking),offset=position==='top'?0:Math.max(0,ordered.length-count),selected=ordered.slice(offset,offset+count).map((column,index)=>{
   const record=column.rows.get(n);
   return {id:column.id,name:column.name,lag:column.lag,rank:offset+index+1,killZodiac:record?.killZodiac||null,killNumbers:record?.killNumbers||[],stats:{...column.stats}};
  });
  const reasons=[];
  if(selected.length<count)reasons.push(`统计范围只有${selected.length}个栏目，需要${count}个`);
  if(!through)reasons.push('尚无前期已开奖排行依据');
  for(const item of selected){if(!item.stats.settled)reasons.push(`${item.name}：前期无有效核验记录`);if(!ZODIACS.includes(item.killZodiac))reasons.push(`${item.name}：本期杀肖资料缺失`);}
  const ready=reasons.length===0,killZodiacs=ZODIACS.filter(z=>selected.some(item=>item.killZodiac===z)),actual=actuals.get(n),actualZodiac=ZODIACS.includes(actual?.zodiac)?actual.zodiac:null;
  let status='review',reason=reasons.join('；');
  if(ready){
   if(actual&&actualZodiac){status=killZodiacs.includes(actualZodiac)?'loss':'win';reason=status==='win'?`实际开${actualZodiac}，未开所杀生肖`:`实际开${actualZodiac}，命中所杀生肖`;}
   else if(actual){reason='开奖结果缺少有效特码生肖，暂不计入正确率';}
   else if(n<=lastDraw){reason='该期历史开奖缺失，暂不计入正确率';}
   else{status='pending';reason='杀肖组合已就绪，等待开奖';}
  }
  rows.push({year,issue:issueText(n),rankingThrough:through?issueText(through):null,selected,killZodiacs,killNumbers:ready?combinedNumbers(selected):null,ready,actualNumber:actual?.number||null,actualZodiac,status,reason});
  // Advance only after the row has been selected and evaluated. Missing target
  // draws never use site claims or stale stored verdicts to affect the ranking.
  for(const column of columns){
   const record=column.rows.get(n),kill=record?.killZodiac;
   if(actual&&actualZodiac&&ZODIACS.includes(kill)){
    const result=kill===actualZodiac?'loss':'win';column.verdicts.set(n,result);column.stats[result]++;column.stats.settled++;column.stats.rate=column.stats.win/column.stats.settled*100;
   }
   if(actual){let streak=0;for(let i=n;i>=1&&column.verdicts.get(i)==='win';i--)streak++;column.stats.currentStreak=streak;}
  }
  if(actual)through=n;
 }
 const wins=rows.filter(r=>r.status==='win'),losses=rows.filter(r=>r.status==='loss'),settled=wins.length+losses.length;
 let currentStreak=0;for(let i=lastDraw;i>=1&&rows[i-1]?.status==='win';i--)currentStreak++;
 const latest=items=>items.length?{year,issue:items.at(-1).issue}:null;
 return {plan:{...plan,...config},period:summary.period,years:summary.years,columnCount:columns.length,rows:rows.reverse(),stats:{total:rows.length,win:wins.length,loss:losses.length,settled,rate:settled?wins.length/settled*100:null,errorRate:settled?losses.length/settled*100:null,latestWin:latest(wins),latestLoss:latest(losses),currentStreak,pending:rows.filter(r=>r.status==='pending').length,review:rows.filter(r=>r.status==='review').length}};
}
