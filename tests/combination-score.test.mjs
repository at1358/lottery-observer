import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCombination,computeCombination,combinationMessage,ALL_NUMBERS} from '../lib/combination.mjs';
import {scoreFifteen,scoringCategory} from '../lib/combination-score.mjs';

const numberStep=values=>({type:'manual',kind:'号码',values:values.join(' '),mode:'include'});
const defaults=[numberStep([1,2,3,4,5]),{type:'manual',kind:'尾数',values:'1尾',mode:'include'},{type:'manual',kind:'头数',values:'0头',mode:'exclude'}];
const plan=(patch={})=>validateCombination({name:'多来源评分15码研究',year:2026,algorithm:'score15',steps:defaults,...patch});
const context=(patch={})=>({year:2026,issue:'305',sources:[],predictions:[],...patch});
const run=(patch={},ctx={})=>computeCombination(plan(patch),context(ctx));
const source=(id,kind='15码',patch={})=>({id,name:id,year:2026,kind,...patch});
const row=(source_id,values,kind='15码',patch={})=>({id:'record-'+source_id,source_id,year:2026,issue:'305',kind,raw:'305期【'+values.join(' ')+'】',parsed:{valid:true,values},first_seen:'2026-11-01T10:00:00Z',...patch});
const contribution=(identity,support,kind='号码',patch={})=>({identity,sourceId:identity,traceIndex:0,label:identity,kind,originalValues:support,mode:'include',matched:support,...patch});
const options={version:1,minimumSources:1,missingPolicy:'available'};

test('score15 validation is versioned, fixed to 15, and defaults to three available sources',()=>{
 const p=plan();assert.equal(p.algorithm,'score15');assert.deepEqual(p.scoring,{version:1,minimumSources:3,missingPolicy:'available'});
 assert.deepEqual(plan({scoring:{version:1,count:15},count:15}).scoring,p.scoring);
 assert.equal(plan({scoring:{minimumSources:60,missingPolicy:'strict'}}).scoring.minimumSources,60);
});
test('unsupported algorithms, versions, counts, source limits and missing policies are rejected',()=>{
 for(const patch of [{algorithm:'ai'},{scoring:{version:2}},{scoring:{version:'1'}},{scoring:{count:14}},{count:16},{scoring:null},{scoring:[]},{scoring:{minimumSources:0}},{scoring:{minimumSources:61}},{scoring:{minimumSources:2.5}},{scoring:{missingPolicy:'guess'}}])assert.throws(()=>plan(patch));
});
test('old plans retain their exact shape, intersection semantics and step limit',()=>{
 const p=validateCombination({name:'原组合',year:2026,steps:[numberStep([1,2,3])]});
 assert.ok(!Object.hasOwn(p,'algorithm'));assert.ok(!Object.hasOwn(p,'scoring'));
 assert.deepEqual(validateCombination({...p,scoring:{version:999}}),p);
 const result=computeCombination(p,context());assert.deepEqual(result.numbers,[1,2,3]);assert.ok(!Object.hasOwn(result,'algorithm'));assert.ok(!Object.hasOwn(result,'warnings'));assert.ok(!Object.hasOwn(result.trace[0],'effect'));
 assert.throws(()=>validateCombination({...p,steps:Array.from({length:31},()=>numberStep([1]))}),/最多30项/);
 assert.equal(plan({steps:Array.from({length:60},()=>numberStep([1]))}).steps.length,60);assert.throws(()=>plan({steps:Array.from({length:61},()=>numberStep([1]))}),/最多60项/);
});
test('complete scoring always returns exactly fifteen unique numbers with ranked details',()=>{
 const result=run();assert.equal(result.status,'complete');assert.equal(result.algorithm,'score15');assert.equal(result.scoringVersion,1);assert.equal(result.numbers.length,15);assert.equal(new Set(result.numbers).size,15);assert.equal(result.total,15);assert.equal(result.scoreDetails.length,49);assert.equal(result.scoreDetails.filter(r=>r.selected).length,15);assert.equal(result.scoringSummary.includedSources,3);assert.equal(result.scoringSummary.groupCount,3);
 assert.ok(result.scoreDetails.every((r,i,all)=>!i||all[i-1].score>r.score||all[i-1].score===r.score&&all[i-1].number<r.number));
 assert.ok(result.trace.every(t=>t.effect==='score'&&t.before.length===49&&t.remaining.length===49&&t.removed.length===0));
});
test('standardized scores match the stated probability-normalized arithmetic',()=>{
 const support=ALL_NUMBERS.slice(0,15),result=scoreFifteen(ALL_NUMBERS,[contribution('one',support)],options),p=15/49;
 assert.ok(Math.abs(result.scoreDetails.find(r=>r.number===1).score-(1-p)/Math.sqrt(p*(1-p)))<1e-11);
 assert.ok(Math.abs(result.scoreDetails.find(r=>r.number===49).score-(-p)/Math.sqrt(p*(1-p)))<1e-11);
 assert.deepEqual(result.numbers,support);assert.equal(result.scoreDetails[0].supportCount,1);assert.equal(result.scoreDetails.at(-1).opposeCount,1);
});
test('categories balance group means rather than counting a large number group repeatedly',()=>{
 const votes=[contribution('a',[1,2,3]),contribution('b',[1,4,5]),contribution('tail',[1,11,21,31,41],'尾数')],result=scoreFifteen(ALL_NUMBERS,votes,options);
 const z=(hit,k)=>((hit?1:0)-k/49)/Math.sqrt(k/49*(1-k/49));
 assert.equal(result.scoringSummary.groupCount,2);
 assert.ok(Math.abs(result.scoreDetails.find(r=>r.number===2).score-((z(true,3)+z(false,3))/2+z(false,5)))<1e-11);
 assert.equal(scoringCategory('15码',ALL_NUMBERS.slice(0,15)),'推荐号码:15');assert.equal(scoringCategory('号码',ALL_NUMBERS.slice(0,36)),'推荐号码:36');assert.equal(scoringCategory('24码',ALL_NUMBERS.slice(0,24)),'推荐号码:other');assert.equal(scoringCategory('杀号码',[1,2,3]),'杀号码');assert.equal(scoringCategory('杀肖',['虎']),'生肖');
});
test('identical supports within one category deduplicate and cannot manufacture three sources',()=>{
 const support=ALL_NUMBERS.slice(0,15),contributors=['a','b','c'].map(id=>contribution(id,support)),result=scoreFifteen(ALL_NUMBERS,contributors,{...options,minimumSources:3});
 assert.equal(result.scoringSummary.includedSources,1);assert.equal(result.scoringSummary.deduplicatedSources,2);assert.deepEqual(result.numbers,[]);assert.match(result.errors.join('；'),/至少需要3项/);
 assert.deepEqual(scoreFifteen(ALL_NUMBERS,contributors,options).scoreDetails,scoreFifteen(ALL_NUMBERS,[contributors[0]],options).scoreDetails);
});
test('one source contributes only its first informative condition even with contradictory modes',()=>{
 const result=run({scoring:{minimumSources:1},steps:[{type:'source',sourceId:'same',mode:'include'},{type:'source',sourceId:'same',mode:'exclude'}]},{sources:[source('same')],predictions:[row('same',ALL_NUMBERS.slice(0,15))]});
 assert.equal(result.status,'complete');assert.equal(result.scoringSummary.includedSources,1);assert.equal(result.scoringSummary.deduplicatedSources,1);assert.equal(result.trace[1].status,'deduplicated');assert.match(result.warnings.join('；'),/同一来源/);assert.deepEqual(result.numbers,ALL_NUMBERS.slice(0,15));
});
test('all-49 and empty support sets are skipped and do not count as information sources',()=>{
 const contributors=[contribution('all',ALL_NUMBERS),contribution('none',[])],r=scoreFifteen(ALL_NUMBERS,contributors,options);
 assert.equal(r.scoringSummary.includedSources,0);assert.equal(r.scoringSummary.skippedSources,2);assert.equal(r.scoringSummary.groupCount,0);assert.deepEqual(r.numbers,[]);assert.ok(r.annotations.every(r=>r.status==='skipped'));
 const later=scoreFifteen(ALL_NUMBERS,[...contributors,contribution('all',[1])],options);assert.equal(later.scoringSummary.includedSources,1);
});
test('available policy skips a missing same-period record and preserves its trace reason',()=>{
 const result=run({steps:[...defaults,{type:'source',sourceId:'missing',mode:'auto'}]},{sources:[source('missing')]});
 assert.equal(result.status,'complete');assert.deepEqual(result.errors,[]);assert.equal(result.scoringSummary.includedSources,3);assert.equal(result.scoringSummary.skippedSources,1);assert.equal(result.trace.at(-1).status,'skipped');assert.match(result.trace.at(-1).error,/缺少.*305/);assert.match(result.warnings.join('；'),/已跳过/);
});
test('strict policy blocks on a missing record even when three good contributors exist',()=>{
 const result=run({scoring:{missingPolicy:'strict'},steps:[...defaults,{type:'source',sourceId:'missing',mode:'auto'}]},{sources:[source('missing')]});
 assert.equal(result.status,'blocked');assert.deepEqual(result.numbers,[]);assert.equal(result.total,null);assert.ok(result.scoreDetails.every(row=>!row.selected));assert.equal(result.trace.at(-1).status,'blocked');
});
test('deleted, wrong-year and unknown-kind sources are hard failures under available policy',()=>{
 const patch={steps:[...defaults,{type:'source',sourceId:'bad',mode:'include'}]};
 for(const ctx of [{sources:[]},{sources:[source('bad','15码',{deleted_batch:'removed'})]},{sources:[source('bad','15码',{year:2025})]},{sources:[source('bad')],predictions:[row('bad',[1,2,3],'unknown')]}]){const result=run(patch,ctx);assert.equal(result.status,'blocked');assert.equal(result.trace.at(-1).status,'blocked');}
});
test('failed, incomplete and missing classification maps are skippable without stale replacement',()=>{
 const patch={steps:[...defaults,{type:'source',sourceId:'soft',mode:'auto'}]};
 for(const ctx of [
  {sources:[source('soft')],predictions:[row('soft',ALL_NUMBERS.slice(0,15))],failures:[{source_id:'soft',year:2026,issue:'305'}]},
  {sources:[source('soft')],predictions:[row('soft',[1], '15码',{parsed:{valid:false,values:[1],warnings:['待更新']}})]},
  {sources:[source('soft','杀段')],predictions:[row('soft',[3],'杀段')]},
  {sources:[source('soft')],predictions:[row('soft',ALL_NUMBERS.slice(0,15),'15码',{issue:'304'})]}
 ]){const result=run(patch,ctx);assert.equal(result.status,'complete');assert.equal(result.scoringSummary.skippedSources,1);assert.equal(result.trace.at(-1).status,'skipped');assert.ok(result.trace.at(-1).error);}
});
test('base failures are always hard and a pool below fifteen never emits fewer candidates',()=>{
 const missing=run({baseMode:'source',baseSourceId:'base'},{sources:[source('base')]});assert.equal(missing.status,'blocked');assert.equal(missing.trace[0].effect,'base');assert.equal(missing.trace[0].status,'blocked');
 const small=run({baseMode:'manual',baseNumbers:ALL_NUMBERS.slice(0,14)});assert.equal(small.status,'blocked');assert.match(small.errors.join('；'),/至少需要15个/);assert.deepEqual(small.numbers,[]);
});
test('the hard base is not a vote and output never contains numbers outside it',()=>{
 const base=ALL_NUMBERS.slice(20,40),result=run({baseMode:'source',baseSourceId:'base'},{sources:[source('base','号码')],predictions:[row('base',base,'号码')]});
 assert.equal(result.status,'complete');assert.deepEqual(result.baseNumbers,base);assert.ok(result.numbers.every(n=>base.includes(n)));assert.equal(result.scoreDetails.length,20);assert.equal(result.scoringSummary.includedSources,3);assert.equal(result.trace[0].effect,'base');assert.equal(result.trace[0].removed.length,29);
 const onlyBase=run({baseMode:'source',baseSourceId:'base',steps:[]},{sources:[source('base')],predictions:[row('base',ALL_NUMBERS.slice(0,15))]});assert.equal(onlyBase.status,'blocked');assert.equal(onlyBase.scoringSummary.includedSources,0);
});
test('malformed pool numbers and deleted custom columns cannot pass available policy',()=>{
 for(const n of [0,50,1.5,'01'])assert.throws(()=>scoreFifteen([n,...ALL_NUMBERS.slice(0,20)],[contribution('one',[1])],options),/01–49/);
 const id='cccccccc-cccc-cccc-cccc-cccccccccccc',r=run({steps:[...defaults,{type:'custom',materialId:id,mode:'include'}]},{customMaterials:[{id,name:'已删除自建',year:2026,kind:'号码',deletedAt:'2026-11-01T00:00:00Z'}],customRecords:[{materialId:id,year:2026,issue:'305',kind:'号码',parsed:{valid:true,values:[1,2,3]}}]});assert.equal(r.status,'blocked');assert.equal(r.trace.at(-1).status,'blocked');
});
test('kill attributes are reverse support scores rather than a hard veto',()=>{
 const own={zodiacs:Object.fromEntries(ALL_NUMBERS.map(n=>[n,[5,17,29,41].includes(n)?'虎':'兔']))};
 const result=run({scoring:{minimumSources:2},steps:[{type:'source',sourceId:'kill',mode:'auto'},numberStep([5])]},{sources:[source('kill','杀肖')],predictions:[row('kill',['虎'],'杀肖',{parsed:{valid:true,values:['虎'],sourceRules:own}})],rules:{zodiacs:Object.fromEntries(ALL_NUMBERS.map(n=>[n,'虎']))}});
 assert.equal(result.status,'complete');assert.equal(result.trace[0].mode,'exclude');assert.deepEqual(result.trace[0].matched,[5,17,29,41]);assert.equal(result.trace[0].supportNumbers.length,45);assert.ok(result.numbers.includes(5));assert.equal(result.trace[0].remaining.length,49);
});
test('a source complement and its equivalent reversed mode give the same contribution',()=>{
 const records=[row('a',ALL_NUMBERS.slice(0,36),'36码'),row('b',ALL_NUMBERS.slice(0,36),'36码')],result=run({workspace:'quick',scoring:{minimumSources:1},steps:[{type:'source',sourceId:'a',mode:'include'},{type:'source',sourceId:'b',mode:'exclude',selection:'complement'}]},{sources:[source('a','36码'),source('b','36码')],predictions:records});
 assert.equal(result.status,'complete');assert.deepEqual(result.trace[0].supportNumbers,result.trace[1].supportNumbers);assert.equal(result.scoringSummary.includedSources,1);assert.equal(result.scoringSummary.deduplicatedSources,1);assert.equal(result.trace[1].status,'deduplicated');
});
test('custom same-period records support both base and scoring without replacing original data',()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',killId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',materials=[{id,name:'自建15码',year:2026,kind:'号码'},{id:killId,name:'自建杀码',year:2026,kind:'杀号码'}],records=[{materialId:id,recordKey:'base305',year:2026,issue:'305',kind:'号码',parsed:{valid:true,values:ALL_NUMBERS.slice(0,15)}},{materialId:killId,recordKey:'kill305',year:2026,issue:'305',kind:'杀号码',parsed:{valid:true,values:[3,4,5]}}],ctx={customMaterials:materials,customRecords:records},original=JSON.stringify(ctx);
 const result=run({baseMode:'custom',baseCustomMaterialId:id,scoring:{minimumSources:1},steps:[{type:'custom',materialId:killId,mode:'auto'}]},ctx);assert.equal(result.status,'complete');assert.equal(result.numbers.length,15);assert.equal(result.trace[1].customRecordKey,'kill305');assert.equal(result.scoringSummary.includedSources,1);assert.deepEqual(result.scoringSummary.customMaterialIds,[killId]);assert.equal(JSON.stringify(ctx),original);
});
test('first complete archives are used and later edited forecasts never replace an original',()=>{
 const first=ALL_NUMBERS.slice(0,15),latest=ALL_NUMBERS.slice(20,35),archived=row('first',first,'15码',{latest_raw:'后改',latest_parsed:JSON.stringify({valid:true,values:latest}),latest_kind:'15码',latest_version:1}),ctx={sources:[source('first')],predictions:[archived]},original=JSON.stringify(ctx);
 const result=run({scoring:{minimumSources:1},steps:[{type:'source',sourceId:'first',mode:'include'}]},ctx);assert.deepEqual(result.numbers,first);assert.equal(JSON.stringify(ctx),original);
 const placeholder={...archived,parsed:{valid:false,values:[],warnings:['占位']},latest_version:0,first_complete_raw:'首次完整',first_complete_parsed:JSON.stringify({valid:true,values:latest}),first_complete_kind:'15码',first_complete_seen_at:'2026-11-01T11:00:00Z'};
 const recovered=run({scoring:{minimumSources:1},steps:[{type:'source',sourceId:'first',mode:'include'}]},{sources:[source('first')],predictions:[placeholder]});assert.deepEqual(recovered.numbers,latest);assert.equal(recovered.trace[0].firstSeen,placeholder.first_complete_seen_at);
});
test('equal score ordering is deterministic and uses the number rather than future draw',()=>{
 const contributors=[contribution('a',ALL_NUMBERS.slice(0,25)),contribution('b',ALL_NUMBERS.slice(25))],r=scoreFifteen(ALL_NUMBERS,contributors,options);assert.ok(r.scoreDetails.every(x=>Math.abs(x.score)<1e-11));assert.deepEqual(r.numbers,ALL_NUMBERS.slice(0,15));assert.deepEqual(scoreFifteen(ALL_NUMBERS,[...contributors].reverse(),options).scoreDetails,r.scoreDetails);
 assert.deepEqual(run({}, {draw:{number:49,zodiac:'虎'}}).numbers,run({}, {draw:{number:1,zodiac:'鼠'}}).numbers);
});
test('scoring messages distinguish rankings from probabilities and remain within robot limits',()=>{
 const p=plan(),r=computeCombination(p,context()),message=combinationMessage(p,{...r,createdAt:'2026-11-01T11:00:00Z'});assert.match(message,/研究候选 15 个/);assert.match(message,/不是命中概率/);assert.match(message,/不是一票否决/);assert.doesNotMatch(message,/剩余候选 49 个/);
 const long=combinationMessage({...p,name:'研究'.repeat(40)},{...r,trace:Array.from({length:60},(_,i)=>({...r.trace[0],index:i+1,label:'栏目'.repeat(35)})),createdAt:'2026-11-01T11:00:00Z'});assert.ok(new TextEncoder().encode(long).length<2048);assert.match(long,/另有/);
});
