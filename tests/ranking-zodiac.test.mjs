import test from 'node:test';
import assert from 'node:assert/strict';
import {buildZodiacRankingHistory,validateZodiacRankingPlan} from '../lib/ranking-zodiac.mjs';
import {buildRankingSummary} from '../lib/ranking-summary.mjs';
import {ZODIACS} from '../lib/number-reference.mjs';

const at=Date.parse('2027-01-01T10:00:00+08:00'),year=2026;
const plan={id:'stat',name:'杀3肖',year,count:2};
const mapping=z=>[ZODIACS.indexOf(z)+1,ZODIACS.indexOf(z)+13,ZODIACS.indexOf(z)+25,ZODIACS.indexOf(z)+37].filter(n=>n<=49);
const draw=(issue,zodiac)=>({year,issue:String(issue).padStart(3,'0'),number:ZODIACS.indexOf(zodiac)+1,zodiac});
function fixture(){
 const draws=['鼠','牛','马','蛇','虎','鸡'].map((z,i)=>draw(i+1,z));
 const predictions={A:['鼠','虎','龙','马','虎','牛'],B:['牛','牛','蛇','鸡','鼠','鸡'],C:['虎','兔','猪','羊','兔','龙'],D:['兔','牛','蛇','龙','猴','猪']};
 const materials=Object.entries(predictions).map(([id,zodiacs],i)=>({plan:{id,name:id,year,lag:i+1},rows:zodiacs.map((killZodiac,n)=>({year,issue:String(n+1).padStart(3,'0'),killZodiac,killNumbers:mapping(killZodiac),status:killZodiac===draws[n].zodiac?'loss':'win'}))}));
 return {plan,materials,draws,at};
}
const row=(result,issue)=>result.rows.find(r=>+r.issue===issue);
test('historical bottom N exactly matches the existing ranking at each prior cutoff, with changing membership',()=>{
 const input=fixture(),before=structuredClone(input),result=buildZodiacRankingHistory(input),chosen=[];
 for(let n=2;n<=6;n++){
  const oracle=buildRankingSummary({...input,year,draws:input.draws.filter(d=>+d.issue<n),materials:input.materials.map(m=>({...m,rows:m.rows.filter(r=>+r.issue<n)}))});
  const expected=oracle.groups.find(g=>g.id==='zodiacs').rows.slice(-plan.count).map(r=>r.id);
  assert.deepEqual(row(result,n).selected.map(s=>s.id),expected);assert.equal(row(result,n).rankingThrough,String(n-1).padStart(3,'0'));chosen.push(expected.join(','));
 }
 assert.ok(new Set(chosen).size>1);assert.deepEqual(row(result,2).selected.map(s=>s.id),['D','A']);assert.deepEqual(row(result,3).selected.map(s=>s.id),['B','D']);assert.deepEqual(input,before);
});

test('top N follows the leading rows of the same prior-period ranking for arbitrary counts',()=>{
 const input=fixture(),before=structuredClone(input);
 for(const count of [1,2,3,4]){
  const result=buildZodiacRankingHistory({...input,plan:{...plan,count,position:'top'}}),chosen=[];
  for(let n=2;n<=6;n++){
   const oracle=buildRankingSummary({...input,year,draws:input.draws.filter(d=>+d.issue<n),materials:input.materials.map(m=>({...m,rows:m.rows.filter(r=>+r.issue<n)}))});
   const expected=oracle.groups.find(g=>g.id==='zodiacs').rows.slice(0,count).map(r=>r.id);
   assert.deepEqual(row(result,n).selected.map(s=>s.id),expected);assert.deepEqual(row(result,n).selected.map(s=>s.rank),Array.from({length:count},(_,i)=>i+1));chosen.push(expected.join(','));
  }
  if(count<4)assert.ok(new Set(chosen).size>1);
 }
 assert.deepEqual(input,before);
 const top=buildZodiacRankingHistory({...input,plan:{...plan,position:'top'}}),bottom=buildZodiacRankingHistory(input);
 assert.deepEqual(row(top,2).selected.map(s=>s.id),['B','C']);assert.notDeepEqual(row(top,2).selected,row(bottom,2).selected);
});

test('legacy omitted position remains bottom and top selection never sees target or future verdicts',()=>{
 const input=fixture(),legacy=buildZodiacRankingHistory(input);
 assert.deepEqual(legacy,buildZodiacRankingHistory({...input,plan:{...plan,position:'bottom'}}));
 const topInput={...input,plan:{...plan,position:'top'}},top=buildZodiacRankingHistory(topInput),changed=structuredClone(topInput);
 for(const d of changed.draws)if(+d.issue>=3)d.zodiac='猪';
 for(const material of changed.materials)for(const record of material.rows)if(+record.issue>=3)record.status='loss';
 const corrected=buildZodiacRankingHistory(changed);
 assert.deepEqual(row(top,3).selected,row(corrected,3).selected);assert.deepEqual(row(top,2),row(corrected,2));
});

test('top excludes removed columns and incomplete selected rows stay outside accuracy denominator',()=>{
 const input=fixture();input.plan={...plan,position:'top'};
 const excluded=buildZodiacRankingHistory({...input,selection:{excluded:{zodiacs:['custom:B']}}});
 assert.equal(excluded.columnCount,3);assert.ok(excluded.rows.every(r=>r.selected.every(s=>s.id!=='B')));
 input.materials.find(m=>m.plan.id==='B').rows=input.materials.find(m=>m.plan.id==='B').rows.filter(r=>+r.issue!==2);
 const missing=buildZodiacRankingHistory(input);assert.equal(row(missing,2).status,'review');assert.match(row(missing,2).reason,/本期杀肖资料缺失/);
 assert.equal(missing.stats.settled,4);assert.equal(missing.stats.rate,missing.stats.win/4*100);
 const tooMany=buildZodiacRankingHistory({...input,plan:{...input.plan,count:12}});assert.equal(tooMany.stats.settled,0);
});
test('target and future draw corrections cannot change the columns selected for that target',()=>{
 const input=fixture(),original=buildZodiacRankingHistory(input),changed=structuredClone(input);changed.draws[2]=draw(3,'蛇');changed.draws[3]=draw(4,'狗');changed.draws[4]=draw(5,'猪');
 for(const material of changed.materials)for(const record of material.rows)if(+record.issue>=3)record.status='loss';
 const corrected=buildZodiacRankingHistory(changed);
 assert.deepEqual(row(original,3).selected,row(corrected,3).selected);assert.equal(row(original,3).status,'win');assert.equal(row(corrected,3).status,'loss');
 assert.deepEqual(row(original,2),row(corrected,2));assert.notDeepEqual(row(original,4).selected,row(corrected,4).selected);
});
test('duplicate zodiac predictions are merged once and elimination is evaluated against independent actual draws',()=>{
 const result=buildZodiacRankingHistory(fixture()),third=row(result,3);
 assert.deepEqual(third.killZodiacs,['蛇']);assert.equal(third.selected.length,2);assert.deepEqual(third.killNumbers,mapping('蛇'));assert.equal(third.status,'win');
 assert.equal(row(result,2).status,'loss');assert.equal(result.stats.settled,5);assert.equal(result.stats.total,6);assert.equal(result.stats.review,1);
 assert.equal(result.stats.rate,result.stats.win/5*100);assert.equal(result.stats.errorRate,result.stats.loss/5*100);
 for(const [field,status] of [['latestWin','win'],['latestLoss','loss']])assert.deepEqual(result.stats[field],{year,issue:result.rows.find(r=>r.status===status).issue});
});
test('configurable counts 2, 3, 4, insufficient columns, missing target values and no history never fabricate results',()=>{
 const input=fixture();for(const count of [2,3,4]){const r=buildZodiacRankingHistory({...input,plan:{...plan,count}});assert.equal(row(r,2).selected.length,count);assert.equal(row(r,1).status,'review');}
 const insufficient=buildZodiacRankingHistory({...input,plan:{...plan,count:5}});assert.equal(insufficient.stats.settled,0);assert.equal(insufficient.stats.rate,null);
 input.materials.find(m=>m.plan.id==='A').rows=input.materials.find(m=>m.plan.id==='A').rows.filter(r=>+r.issue!==2);
 const missing=buildZodiacRankingHistory(input);assert.equal(row(missing,2).status,'review');assert.match(row(missing,2).reason,/本期杀肖资料缺失/);
 assert.equal(buildZodiacRankingHistory({plan,at}).stats.rate,null);
});
test('same-year scope, current ranking exclusions and deleted/ineligible materials are respected',()=>{
 const input=fixture();input.materials.push({...structuredClone(input.materials[0]),plan:{id:'old',name:'old',year:2025}},{...structuredClone(input.materials[0]),plan:{id:'deleted',name:'deleted',year,deletedAt:'now'}},{...structuredClone(input.materials[0]),plan:{id:'positive',name:'positive',year,type:'manual-zodiacs'}});
 const result=buildZodiacRankingHistory({...input,selection:{excluded:{zodiacs:['custom:A']}}});assert.equal(result.columnCount,3);
 assert.ok(result.rows.every(r=>r.selected.every(s=>['B','C','D'].includes(s.id))));
 const nextYear=buildZodiacRankingHistory({...input,plan:{...plan,year:2025}});assert.equal(nextYear.stats.settled,0);
});
test('current pending records are computed before a draw, but future prefilled rows never expand the history',()=>{
 const input=fixture();input.draws=input.draws.slice(0,3);input.expected={'2026-004':{year,issue:'004',date:'2026-01-04'}};input.at=Date.parse('2026-01-04T12:00:00+08:00');
 const result=buildZodiacRankingHistory(input);assert.equal(result.period.issue,'004');assert.equal(result.rows.length,4);assert.equal(row(result,4).status,'pending');assert.equal(row(result,4).ready,true);assert.equal(row(result,4).actualNumber,null);
 const count=result.stats.settled;input.draws.push(draw(4,'龙'));const after=buildZodiacRankingHistory(input);assert.equal(after.stats.settled,count+1);assert.deepEqual(row(result,4).selected,row(after,4).selected);
});
test('missing draw or zodiac stays unverified and a partial/conflicting number mapping never blocks valid zodiac review',()=>{
 const input=fixture();input.draws=input.draws.filter(d=>+d.issue!==3);let result=buildZodiacRankingHistory(input);assert.equal(row(result,3).status,'review');assert.match(row(result,3).reason,/历史开奖缺失/);
 input.draws=fixture().draws;input.draws[2].zodiac='';result=buildZodiacRankingHistory(input);assert.equal(row(result,3).status,'review');
 input.draws=fixture().draws;input.materials.find(m=>m.plan.id==='B').rows[2].killNumbers=[];result=buildZodiacRankingHistory(input);assert.equal(row(result,3).status,'win');assert.equal(row(result,3).killNumbers,null);
 input.materials.find(m=>m.plan.id==='B').rows[2].killNumbers=[1,2,3,4];result=buildZodiacRankingHistory(input);assert.equal(row(result,3).killNumbers,null);
});
test('configuration rejects invalid counts and years',()=>{
 for(const count of [0,13,2.5,'abc'])assert.throws(()=>validateZodiacRankingPlan({...plan,count}),/1–12/);
 assert.throws(()=>validateZodiacRankingPlan({...plan,year:'abc'}),/年份/);assert.throws(()=>validateZodiacRankingPlan({...plan,name:'x'.repeat(61)}),/名称/);
 for(const position of ['',null,'head','TOP',1])assert.throws(()=>validateZodiacRankingPlan({...plan,position}),/选取位置/);
 assert.equal(validateZodiacRankingPlan(plan).position,'bottom');assert.equal(validateZodiacRankingPlan({...plan,position:'top',name:''}).name,'头部2栏 · 杀肖统计');
});
