'use client';
import {useEffect,useState} from 'react';
import {ArrowRight,FlaskConical,RefreshCw,Play,Save} from 'lucide-react';
import {workspaceHref} from './mobile-navigation';
import PageJump from './page-jump';
import './analysis.css';

type Api=(path:string,data?:unknown,signal?:AbortSignal)=>Promise<unknown>;
type Tally={hits:number,n:number,rate:number|null};
type Entry={id:string,name:string};
type Ranked=Entry&{kind:string,strict:Tally,all:Tally,recent:Tally[],theory:number|null,excess:number|null,interval:number[]|null,missing:number,edits:number};
type Header={year:number,years:number[]};
type ArchiveData=Header&{ranking:Ranked[],latest?:string};
type Catalog=Header&{sources:(Entry&{kind:string})[],custom:(Entry&{type:string})[],plans:(Entry&{hasExclusions:boolean,algorithm?:string})[]};
type Option=Entry&{kind:string,key:string,canBase:boolean,source?:boolean};
type Plan={name:string,steps:unknown[],baseMode:string,workspace?:string};
type Payment={issue:string,stake:number,returned:number,profit:number,balance:number,dip:number};
type Account={totalReturnCents:number,profitable:number,losing:number,settled:number,profitCents:number,balanceCents:number,totalStakeCents:number,roi:number|null,hitRate:number|null,breakEven:number|null,drawdown:number,lossRun:number};
type Candidate=Tally&{chosen:boolean,id:number,name:string,plan:Plan|null,training:Tally,validation:Tally,recent:Tally,
 average:number|null,theory:number|null,misses:number,empty:number,available:number,errors:string[],simulation:Account&{entries:Payment[]},alternate:Account|null,
 periods:{issue:string,number:number,numbers:number[],hit:boolean}[]};
type Kill={index:number,name:string,issues:string[],killed:number,eligible:number,rescued:number,unique:number,overlap:number,left:number,solo:Tally,original:Tally,without:Tally};
type Miss={issue:string,number:number,killers:{index:number,name:string,kind:string,values:(number|string)[]}[]};
type Comparison={missed:Miss[],common:number,total:number,split:number|null,history:boolean,config:{oddsHundredths:number,initialCapitalCents:number,stakeCents:number},otherOdds:number|null,reports:Candidate[],exclusions:Kill[]};
const message=(e:unknown)=>e instanceof Error?e.message:'请求未完成';
const pct=(n:number|null)=>n==null?'—':(n*100).toFixed(1)+'%';
const avg=(n:number|null)=>n==null?'—':n.toFixed(1);
const money=(v:number)=>'¥'+(v/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const pad=(n:number)=>String(n).padStart(2,'0');
const rate=(r:Tally)=>r.n?<span>{pct(r.rate)} <small>{r.hits}/{r.n}</small></span>:'—';
const link=(key:string)=>workspaceHref('/?view='+key);

const tabs=['组合回测','误杀分析','模拟收益排行'];
const actionLabels=['开始回测','分析误杀','计算收益排行'];
function Tabs({tab,select}:{tab:number,select:(n:number)=>void}){
 return <div className="lab-tabs">{tabs.map((name,i)=><button key={name} aria-pressed={tab===i} onClick={()=>select(i)}>{name}</button>)}</div>;
}

export default function AnalysisPanel({api,ranking,readonly,refreshVersion,initialTab}:{initialTab:number,api:Api,ranking:boolean,readonly:boolean,refreshVersion:number}){
 const [year,setYear]=useState(''),[data,setData]=useState<ArchiveData|Catalog>(),[error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  api('analysis?mode='+(ranking?'ranking':'catalog')+'&year='+year,undefined,controller.signal)
   .then(d=>{if(!controller.signal.aborted){setData(d as ArchiveData|Catalog);setError('');}})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return ()=>controller.abort();
 },[api,year,ranking,refresh,refreshVersion]);
 return <div className="lab">
  <section className="lab-intro">
   <div><strong><FlaskConical size={17}/>{ranking?'开奖前正确率排行':initialTab?tabs[initialTab]:'智能组合分析'}</strong>
    <p>{ranking?'同一栏目，对比历史成绩和截止前首次完整留档。':'手选资料或载入方案，按开奖顺序逐期复算。只做历史模拟，不执行采集、推送或扣款。'}</p>
   </div>
   <div className="lab-actions">
    {data&&<select aria-label="分析年份" value={data.year} onChange={e=>{setYear(e.target.value);setData(undefined);}}>{data.years.map((v:number)=><option key={v} value={v}>{v} 年</option>)}</select>}
    <button className="secondary" onClick={()=>setRefresh(v=>v+1)} aria-label="刷新资料"><RefreshCw size={15}/></button>
    <a href={link(ranking?'analysis':'ranking-archive')}>{ranking?'智能组合分析':'开奖前排行'} <ArrowRight size={14}/></a>
   </div>
  </section>
  {error?<p role="alert">{error}</p>:!data?<p role="status">正在核对留档…</p>:'ranking' in data?<Archive data={data}/>:readonly?<p>只读账号可查看开奖前排行，运行组合回测需要操作权限。</p>:<Lab key={data.year} data={data} api={api} initialTab={initialTab}/>}
 </div>;
}

function Archive({data}:{data:ArchiveData}){
 const [q,setQ]=useState(''),[minimum,setMinimum]=useState(0),[order,setOrder]=useState('rate');
 const rows=data.ranking.filter((s)=>s.strict.n>=minimum&&(s.name+s.kind).toLowerCase().includes(q.trim().toLowerCase()));
 const value=(r:Ranked)=>order==='rate'?r.strict.rate:order==='n'?r.strict.n:r.excess;
 rows.sort((a,b)=>(value(b)??-2)-(value(a)??-2));
 return <section className="panel">
  <div className="lab-toolbar">
   <b>截至 {data.latest?data.latest+' 期':'暂无开奖'} · {rows.length} 个栏目</b>
   <input type="search" aria-label="查找栏目" placeholder="栏目名称或类型" value={q} onChange={e=>setQ(e.target.value)}/>
   <select aria-label="最低样本" value={minimum} onChange={e=>setMinimum(+e.target.value)}>{[0,10,30,60,100].map(n=><option key={n} value={n}>{n?'至少 '+n+' 期':'所有样本'}</option>)}</select>
   <select aria-label="排行依据" value={order} onChange={e=>setOrder(e.target.value)}><option value="rate">开奖前正确率</option><option value="excess">超出理论值</option><option value="n">留档样本量</option></select>
  </div>
  <div className="table-scroll"><table><thead><tr>{['采集栏目','开奖前 · 中/样本','全部历史','近10期','近30期','近60期','理论值','超出理论','样本量 · 95%区间','开奖后改稿','缺失期数'].map(t=><th key={t}>{t}</th>)}</tr></thead>
   <tbody>{rows.map((s,i:number)=><tr key={s.id}>
    <td><a href={workspaceHref('/materials/'+s.id)}>{i+1}. {s.name}</a></td>
    <td className="lab-focus">{rate(s.strict)}</td><td>{rate(s.all)}</td>{s.recent.map((v,j:number)=><td key={j}>{rate(v)}</td>)}
    <td>{pct(s.theory)}</td><td className={s.excess==null?'':s.excess>0?'lab-good':s.excess<0?'lab-bad':''}>{s.excess==null?'—':(s.excess>0?'+':'')+avg(s.excess*100)+' 个百分点'}</td>
    <td>{s.interval?<>{s.strict.n<30?'偏少':s.strict.n<100?'一般':'较多'} <small>{s.interval.join('–')}%</small></>:'—'}</td>
    <td>{s.edits} 次</td><td>{s.missing} 期</td>
   </tr>)}</tbody></table></div>
  {!rows.length&&<p>没有符合筛选条件的采集栏目。</p>}
  <p className="lab-note">开奖前按每期采集截止和北京时间 21:35 中较早者判断，有实际开奖时间时还须早于开奖。补录仅计入全部历史。近 10、30、60 期以已开奖期为窗口，分母只计其中有效留档。缺失只计有失败记录的已开奖期。</p>
  <p className="lab-note">理论值按每期符合条件的号码数 ÷ 49 取平均，无法完整核对时显示 —。样本量分档以 30、100 期为界，区间为历史正确率的 Wilson 95% 估计，不代表下期概率。</p>
 </section>;
}

function Lab({data,api,initialTab}:{data:Catalog,api:Api,initialTab:number}){
 const [tab,setTab]=useState(initialTab);
 const [initial]=useState(()=>{
  const planId=(initialTab===1?data.plans.find(p=>p.hasExclusions):initialTab===2?data.plans[0]:null)?.id||'';
  const compare=initialTab===2?data.plans.slice(1,7).map(p=>p.id):[];
  return {planId,compare,year:data.year};
 });
 const [planId,setPlan]=useState(initial.planId),[algorithm,setAlgorithm]=useState('filter'),[base,setBase]=useState('');
 const [steps,setSteps]=useState<Record<string,string>>({}),[search,setSearch]=useState(''),[compare,setCompare]=useState<string[]>(initial.compare);
 const [params,setParams]=useState<Record<string,string|number|boolean>>({from:1,to:366,capital:2000,stake:10,odds:47,otherOdds:'',history:false,minimum:3,missing:'available'});
 const [result,setResult]=useState<Comparison>(),[error,setError]=useState(''),[busy,setBusy]=useState(!!initial.planId);
 const [original,setOriginal]=useState<Comparison>();
 useEffect(()=>{
  if(!initial.planId)return;
  const controller=new AbortController();
  api('analysis/backtest',initial,controller.signal).then(response=>{
   if(!controller.signal.aborted)setResult(response as Comparison);
  }).catch(e=>{if(!controller.signal.aborted)setError(message(e));})
   .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>controller.abort();
 },[api,initial]);
 const options:Option[]=[...data.sources.map((s)=>({...s,key:'s'+s.id,source:true,canBase:['15码','24码','36码','号码'].includes(s.kind)})),
  ...data.custom.map((s)=>({...s,key:'c'+s.id,kind:({'manual-kill':'杀号码','manual-numbers':'号码','manual-zodiacs':'生肖'} as Record<string,string>)[s.type]||'杀肖',canBase:s.type==='manual-numbers'}))];
 const baseItem=options.find(s=>s.key===base);
 const selected=Object.keys(steps).map(key=>options.find(s=>s.key===key)).filter(Boolean) as Option[];
 const plan={name:'手选组合',year:data.year,...(algorithm==='score15'?{algorithm,scoring:{minimumSources:+params.minimum,missingPolicy:params.missing}}:{}),
  ...(baseItem?.source?{baseMode:'source',baseSourceId:baseItem.id}:baseItem?{baseMode:'custom',baseCustomMaterialId:baseItem.id}:{baseMode:'all'}),
  steps:selected.map(s=>({...s.source?{type:'source',sourceId:s.id}:{type:'custom',materialId:s.id},mode:steps[s.key]}))};
 function change(key:string,value:string|boolean){setParams({...params,[key]:value});}
 function toggle(id:string,enabled:boolean){const next={...steps};if(enabled)next[id]='auto';else delete next[id];setSteps(next);}
 async function run(override?:Plan){
  const resultBefore=result;setBusy(true);setError('');
  try{
   const result=await api('analysis/backtest',{...params,year:data.year,plan:override||plan,planId:override?'':planId,compare});
   setOriginal(override?original||resultBefore:undefined);
   setResult(result as Comparison);
   requestAnimationFrame(()=>document.querySelector('.lab-results')?.scrollIntoView({block:'start'}));
  }catch(e){setError(message(e));setResult(undefined);}finally{setBusy(false);}
 }
 return <>
  <section className="panel">
   {!result&&<Tabs tab={tab} select={setTab}/>}
   <fieldset disabled={busy} onChange={e=>{if(!e.target.matches('input[type=search]')){setResult(undefined);setError('');}}}>
    <div className="lab-toolbar">
     <label>主方案<select value={planId} onChange={e=>{setPlan(e.target.value);setCompare(compare.filter(id=>id!==e.target.value));}}><option value="">手选资料组合</option>{data.plans.map((p)=><option key={p.id} value={p.id}>{p.name}{p.algorithm==='score15'?' · 评分':p.hasExclusions?' · 有排除':''}</option>)}</select></label>
     <label>样本范围<select value={params.history?'all':'strict'} onChange={e=>change('history',e.target.value==='all')}><option value="strict">仅开奖前留档</option><option value="all">历史回测 · 含补录</option></select></label>
     {['from','to'].map((k,i)=><label key={k}>{i?'结束期':'起始期'}<input type="number" min="1" max="366" value={String(params[k])} onChange={e=>change(k,e.target.value)}/></label>)}
    </div>
    {!planId&&<>
     <div className="lab-toolbar">
      <label>基础号码池<select value={base} onChange={e=>{setBase(e.target.value);toggle(e.target.value,false);}}><option value="">全部 49 码</option>{options.filter(s=>s.canBase).map(s=><option value={s.key} key={s.key}>{s.name}</option>)}</select></label>
      <label>计算方式<select value={algorithm} onChange={e=>setAlgorithm(e.target.value)}><option value="filter">保留与排除</option><option value="score15">多来源评分 · 多档对比</option></select></label>
      {algorithm==='score15'&&<><label>最少有效来源<input type="number" value={String(params.minimum)} min={1} max={60} onChange={e=>change('minimum',e.target.value)}/></label><label>缺项处理<select value={String(params.missing)} onChange={e=>change('missing',e.target.value)}><option value="available">跳过缺项</option><option value="strict">必须齐全</option></select></label></>}
     </div>
     <div className="lab-toolbar"><b>条件 · 已选 {selected.length} 项</b><input type="search" placeholder="查找采集或自建资料" value={search} onChange={e=>setSearch(e.target.value)}/>
      <button className="lab-link" onClick={()=>{setSteps({});setResult(undefined);}}>清空条件</button></div>
     <div className="lab-picker">{options.filter(s=>s.key!==base&&(s.name+s.kind).toLowerCase().includes(search.trim().toLowerCase())).map(s=>
      <label key={s.key}><input type="checkbox" checked={!!steps[s.key]} onChange={e=>toggle(s.key,e.target.checked)}/><small>{s.source?'采集':'自建'}</small>{s.name}</label>)}</div>
     {selected.map((s,i)=><div key={s.key} className="lab-step"><span>{i+1}. {s.name}</span><select aria-label={s.name+'处理方式'} value={steps[s.key]} onChange={e=>setSteps({...steps,[s.key]:e.target.value})}>
      <option value="auto">自动 · {s.kind}</option><option value="include">{algorithm==='score15'?'正向支持':'保留'}</option><option value="exclude">{algorithm==='score15'?'反向支持':'排除'}</option>
     </select><button className="lab-link" onClick={()=>{toggle(s.key,false);setResult(undefined);}}>移除</button></div>)}
    </>}
    {data.plans.length>0&&<details><summary>对照已有组合 · 已选 {compare.length} / 6</summary><div className="lab-actions">
     <button className="lab-link" onClick={()=>{setCompare(data.plans.filter(p=>p.id!==planId).slice(0,6).map(p=>p.id));setResult(undefined);}}>选择前 6 个对照</button>
     <button className="lab-link" onClick={()=>{setCompare([]);setResult(undefined);}}>清空对照</button></div><div className="lab-picker">{data.plans.filter((p)=>p.id!==planId).map((p)=><label key={p.id}><input type="checkbox" checked={compare.includes(p.id)} disabled={!compare.includes(p.id)&&compare.length>=6} onChange={e=>setCompare(e.target.checked?[...compare,p.id]:compare.filter(id=>id!==p.id))}/>{p.name}</label>)}</div></details>}
    <div className="lab-toolbar">{['capital','stake','odds','otherOdds'].map((k,i)=><label key={k}>{['初始本金（元）','每号金额（元）','返还倍数','对照倍数（选填）'][i]}<input type="number" step=".01" value={String(params[k])} onChange={e=>change(k,e.target.value)}/></label>)}
     <button className="primary" onClick={()=>run()}><Play size={15}/>{busy?'正在计算…':actionLabels[tab]}</button></div>
   </fieldset>
   {tab===1&&<p className="lab-note">选择含排除条件的主方案，或手选资料并将条件设为排除。评分只改变排序，不会直接误杀。</p>}
   {tab===2&&<p className="lab-note">展开“对照已有组合”可选择最多 6 个其他方案。排行以所有所选方案均可计算的期数为准。</p>}
   <p className="lab-note">按共同有效期对照。自建资料没有开奖前时间凭据时，可切换到含补录的历史回测。评分按已有 15 码规则，同时比较可用的 5、10、20、24、36 码档。收益按每号金额 × 返还倍数减当期总投入。</p>
   {error&&<p role="alert">{error}</p>}
  </section>
  {result&&<Results key={JSON.stringify([result.common,...result.reports.map((r)=>r.name)])} value={result} api={api} run={run} busy={busy} tab={tab} setTab={setTab}
   restore={original?()=>{setResult(original);setOriginal(undefined);}:undefined}
   clearCompare={compare.length?()=>{setCompare([]);setResult(undefined);setOriginal(undefined);}:undefined}/>}
 </>;
}

function Results({value,api,run,busy,tab,setTab,restore,clearCompare}:{tab:number,setTab:(n:number)=>void,restore?:()=>void,clearCompare?:()=>void,value:Comparison,api:Api,run:(plan:Plan)=>void,busy:boolean}){
 const [selected,setSelected]=useState(0),[page,setPage]=useState(1);
 const [saved,setSaved]=useState(''),[saving,setSaving]=useState(false),[draft,setDraft]=useState<string|null>(null);
 const reports:Candidate[]=value.reports,primary=reports.find(s=>s.id===0)!,detail=reports.find(s=>s.id===selected)||primary;
 const [order,setOrder]=useState('profit'),[chosenOnly,setChosenOnly]=useState(tab===2&&reports.filter(r=>r.chosen).length>1);
 const sortValue=(s:Account)=>order==='roi'?s.roi??-Infinity:order==='drawdown'?-s.drawdown:order==='run'?-s.lossRun:s.profitCents;
 const profit=reports.filter(r=>!chosenOnly||r.chosen).sort((a,b)=>Number(!!b.simulation.settled)-Number(!!a.simulation.settled)||sortValue(b.simulation)-sortValue(a.simulation)||a.id-b.id);
 const soloKills=value.missed.filter(m=>m.killers.length===1).length;
 const possible=primary.hits+value.missed.length;
 function inspect(s:Candidate){setSelected(s.id);setPage(1);setSaved('');setDraft(null);}
 function repeat(e:Kill,solo:boolean){
  const plan=primary.plan!;
  const exclusions=value.exclusions.map((x)=>x.index);
  const steps=plan.steps.filter((_,i:number)=>solo?!exclusions.includes(i)||i===e.index:i!==e.index);
  run({...plan,name:((solo?'单独分析 · ':'移除 · ')+e.name).slice(0,80),steps});
 }
 async function save(){
  const name=draft?.trim();
  if(!name)return;
  setSaving(true);
  try{await api('combinations/save',{...detail.plan,name});setDraft(null);setSaved('已保存到'+(detail.plan?.workspace==='quick'?'快速计算':'组合计算')+' · '+name);}
  catch(e){setSaved(message(e));}finally{setSaving(false);}
 }
 const count=value.common;
 return <section className="panel lab-results">
  <Tabs tab={tab} select={i=>{if(i===2&&chosenOnly&&!detail.chosen)inspect(primary);setTab(i);}}/>
  {restore&&<button className="lab-link" disabled={busy} onClick={restore}>← 返回原方案结果</button>}
  {tab===1&&value.exclusions.length?<div className="lab-overview">
   <div>排除前可中<strong>{possible} 期</strong></div><div>实际误杀（去重）<strong>{value.missed.length} 期</strong></div>
   <div>单项误杀<strong>{soloKills} 期</strong></div><div>多项共同误杀<strong>{value.missed.length-soloKills} 期</strong></div>
  </div>:tab===2&&count?<div className="lab-overview">
   <div>共同有效期<strong>{count} / {value.total}</strong></div><div>参与排行<strong>{profit.filter(r=>r.simulation.settled).length} 组</strong></div>
   <div>初始本金<strong>{money(value.config.initialCapitalCents)}</strong></div><div>每号金额<strong>{money(value.config.stakeCents)}</strong></div>
  </div>:<div className="lab-overview"><div>共同有效期<strong>{count} / {value.total}</strong></div><div>主方案命中率<strong>{pct(primary.rate)}</strong></div><div>后段验证<strong>{pct(primary.validation.rate)}</strong></div><div>最大回撤<strong>{primary.simulation.settled?money(primary.simulation.drawdown):'—'}</strong></div></div>}
  <p className="lab-note">{value.history?'历史回测含补录':'截止前留档回测'} · 主方案「{primary.name}」 · 排除 {value.total-count} 期未集齐或不可算资料。{tab!==0?'':value.split?'按期序以前 80% 排序，从第 '+String(value.split).padStart(3,'0')+' 期开始独立验证。':'样本不足以分段验证。'}留码越多，理论命中率也越高。固定规则历史复算，不能保证下期命中。</p>
  {!count?<div className="lab-empty"><b>暂无共同有效期</b><p>可取消部分对照、扩大期号范围或检查缺失条件。</p>{clearCompare&&<button onClick={clearCompare} className="secondary">清空对照，仅保留主方案</button>}{reports.filter(r=>r.plan).map(r=><p key={r.id}>{r.name} · 可算 {r.available} 期 {r.errors.join(' / ')}</p>)}</div>:<>
   {tab===0&&<div className="table-scroll"><table>
    <thead><tr>{['方案 · 按前段排序','前段命中','后段验证','全部命中','近30有效期','平均留码','理论值','最长连错','空池','可算期数'].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{reports.map(r=><tr key={r.id} className={detail===r?'lab-current':''}>
     <td><button className="lab-link" onClick={()=>inspect(r)}>{r.name}</button></td><td>{rate(r.training)}</td><td className="lab-focus">{rate(r.validation)}</td>
     <td>{rate(r)}</td><td>{rate(r.recent)}</td><td>{avg(r.average)}</td><td>{pct(r.theory)}</td><td>{r.misses} 期</td><td>{r.empty}</td><td>{r.available}</td>
    </tr>)}</tbody>
   </table></div>}
   {tab===1&&(value.exclusions.length?<><div className="table-scroll"><table>
    <thead><tr>{['主方案排除项','误杀 / 原可中','移除可挽回','独有排除','重叠排除','执行后剩余','单独命中','原组合','移除后','重新回测'].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{value.exclusions.map((e)=><tr key={e.index}>
     <td>{e.name}<small className="lab-issues">{e.issues.length?'误杀期号 '+e.issues.join('、'):'未误杀'}</small></td>
     <td className={e.killed?'lab-bad':''}>{e.killed} / {e.eligible}<small className="lab-issues">{pct(e.eligible?e.killed/e.eligible:null)}</small></td><td>{e.rescued} 期</td>
     <td>{avg(e.unique)}</td><td>{avg(e.overlap)}</td><td>{avg(e.left)}</td>
     <td>{rate(e.solo)}</td><td>{rate(e.original)}</td><td>{rate(e.without)}</td>
     <td><button className="lab-link" disabled={busy} onClick={()=>repeat(e,true)}>单独分析</button>
     <button className="lab-link" disabled={busy||primary.plan!.steps.length===1&&primary.plan!.baseMode==='all'} onClick={()=>repeat(e,false)}>移除并重算</button></td>
    </tr>)}</tbody>
   </table></div><p className="lab-note">误杀指基础池和全部保留条件原本能中，却被该条件排除。多项误杀同一号码时不能重复算作可挽回。排除及剩余为每期平均码数。表内对照用同一批期数，重新回测按新条件重新取样，不修改原方案。</p><Misses value={value}/></>:<p className="lab-note">请选择含排除项的保留与排除组合。评分中的反向支持不会直接删除号码。</p>)}
    {tab===2&&<><div className="lab-toolbar">
    <label>排行依据<select value={order} onChange={e=>setOrder(e.target.value)}><option value="profit">净收益从高到低</option><option value="roi">收益率从高到低</option><option value="drawdown">最大回撤从小到大</option><option value="run">最长连亏从短到长</option></select></label>
    <label>展示范围<select value={chosenOnly?'chosen':'all'} onChange={e=>{setChosenOnly(e.target.value==='chosen');if(!detail.chosen)inspect(primary);}}><option value="chosen">仅所选组合</option><option value="all">含自动对照方案</option></select></label></div>
    <div className="table-scroll"><table>
    <thead><tr>{['排名 · 方案',value.config.oddsHundredths/100+' 倍净收益',...(value.otherOdds?[value.otherOdds+' 倍净收益']:[]),'结余','总投入','收益率','命中率','盈亏平衡命中率','平均留码','最大回撤','最长连亏','结算期数'].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{profit.map((r,i)=>{const s=r.simulation;return <tr key={r.id} className={detail===r?'lab-current':''}>
     <td><button className="lab-link" onClick={()=>inspect(r)}>{s.settled?String(i+1).padStart(2,'0'):'—'} · {r.name}</button></td>
     <td className={s.profitCents<0?'lab-bad':'lab-good'}>{s.settled?money(s.profitCents):'—'}</td>
     {r.alternate&&<td className={r.alternate.profitCents<0?'lab-bad':'lab-good'}>{s.settled?money(r.alternate.profitCents):'—'}</td>}
     <td>{money(s.balanceCents)}</td><td>{money(s.totalStakeCents)}</td><td>{pct(s.roi)}</td><td>{pct(s.hitRate)}</td>
     <td>{pct(s.breakEven)}</td><td>{avg(r.average)}</td><td>{money(s.drawdown)}</td><td>{s.lossRun}</td><td>{s.settled}</td>
    </tr>})}</tbody>
   </table></div><p className="lab-note">结余、回撤和盈亏平衡均按主倍数计算。空池在组合命中率中算未中，在收益表中不投入、不结算。最大回撤从期初本金或后续最高余额起算，余额可为负数。历史盈亏仅作模拟。</p>
   <Balance detail={detail} capital={value.config.initialCapitalCents}/></>}
   {tab!==1&&<>
    <div className="lab-toolbar"><b>逐期明细 · {detail.name}</b>
     {detail.plan?<button className="secondary" onClick={()=>{setDraft(detail.name.slice(0,80));setSaved('');}} disabled={saving||busy}><Save size={14}/>另存为新组合</button>:<small>仅供对照，不写入方案</small>}
     <span role="status">{saved}</span></div>
    {draft!==null&&<div className="lab-toolbar"><label>新组合名称<input value={draft} maxLength={80} onChange={e=>setDraft(e.target.value)}/></label>
     <button className="primary" disabled={saving||busy||!draft.trim()} onClick={save}>确认保存</button>
     <button className="secondary" onClick={()=>setDraft(null)} disabled={saving}>取消</button>
     <small>定时计算和推送默认关闭</small></div>}
    <div className="table-scroll"><table><thead><tr><th>期号</th>{tab===2&&<><th>当期盈亏</th><th>期末余额</th><th>投入</th><th>返还</th><th>回撤</th></>}<th>候选号码</th><th>特码</th><th>核对</th><th>分段</th></tr></thead>
    <tbody>{[...detail.periods].reverse().slice((page-1)*12,page*12).map((r)=><tr key={r.issue}>
     <td>{r.issue}</td>{tab===2&&<CashCells entry={detail.simulation.entries.find(e=>e.issue===r.issue)!}/>}<td className="lab-numbers">{r.numbers.length?r.numbers.map((n:number)=><span key={n} className={n===r.number?'lab-hit':''}>{pad(n)} </span>):'空池'}</td>
     <td>{pad(r.number)}</td><td className={r.hit?'lab-good':'lab-bad'}>{r.hit?'正确':'错误'}</td><td>{value.split&&+r.issue>=value.split?'后段验证':'前段'}</td></tr>)}</tbody></table></div>
    <div className="lab-actions"><button className="secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>上一页</button>
     <PageJump page={page} pages={Math.ceil(count/12)} onChange={setPage} label="回测明细"/>
     <button className="secondary" disabled={page>=Math.ceil(count/12)} onClick={()=>setPage(page+1)}>下一页</button></div>
   </>}
  </>}
 </section>;
}

function CashCells({entry}:{entry:Payment}){
 return <>
  <td className={entry.profit<0?'lab-bad':entry.profit>0?'lab-good':''}>{entry.stake?money(entry.profit):'未投入'}</td>
  <td>{money(entry.balance)}</td><td>{money(entry.stake)}</td><td>{money(entry.returned)}</td><td>{money(entry.dip)}</td>
 </>;
}

function Balance({detail,capital}:{detail:Candidate,capital:number}){
 const account=detail.simulation;
 const values=[capital,...account.entries.map(e=>e.balance)];
 const hi=Math.max(...values),lo=Math.min(...values);
 const y=(v:number)=>hi===lo?55:10+(hi-v)*90/(hi-lo);
 const points=values.map((v,i)=>[i*600/(values.length-1),y(v)].join(',')).join(' ');
 return <div className="lab-balance">
  <div className="lab-actions"><b>余额走势 · {detail.name}</b><strong className={account.profitCents<0?'lab-bad':'lab-good'}>结余 {money(account.balanceCents)}</strong></div>
  <p>总返还 {money(account.totalReturnCents)}　盈利 {account.profitable} 期　亏损 {account.losing} 期　未投入 {detail.empty} 期</p>
  <svg viewBox="0 0 600 110" preserveAspectRatio="none" role="img" aria-label={'历史余额，最高 '+money(hi)+'，最低 '+money(lo)}>
   <polygon points={'0,110 '+points+' 600,110'} fill="#3086ff" opacity=".09"/>
   <line x1={0} x2={600} y1={y(capital)} y2={y(capital)} stroke="#94b1da" strokeDasharray="5 4"/>
   <polyline fill="none" stroke="#1972df" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points}/>
  </svg>
  <div className="lab-actions"><small>初始 {money(capital)}</small><small>最低 {money(lo)}</small><small>最高 {money(hi)}</small><small>至 {account.entries.at(-1)?.issue} 期</small></div>
 </div>;
}

function Misses({value}:{value:Comparison}){
 const [condition,setCondition]=useState('all'),[category,setCategory]=useState('all'),[page,setPage]=useState(1);
 const rows=value.missed.filter(m=>(condition==='all'||m.killers.some(k=>String(k.index)===condition))
  &&(category==='all'||(category==='one'?m.killers.length===1:m.killers.length>1))).reverse();
 const pages=Math.ceil(rows.length/12);
 return <>
  <div className="lab-toolbar"><b>逐期误杀明细 · {rows.length} 期</b>
   <label>排除条件<select value={condition} onChange={e=>{setCondition(e.target.value);setPage(1);}}>
    <option value="all">所有排除条件</option>{value.exclusions.map(e=><option key={e.index} value={e.index}>{e.name}</option>)}
   </select></label>
   <label>误杀类型<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}>
    <option value="all">全部误杀</option><option value="one">单项误杀</option><option value="many">共同误杀</option>
   </select></label>
  </div>
  {rows.length?<div className="table-scroll"><table><thead><tr><th>期号 · 特码</th><th>误杀条件与当期取值</th><th>只移除一项</th></tr></thead>
   <tbody>{rows.slice((page-1)*12,page*12).map(m=><tr key={m.issue}>
    <td>{m.issue} 期 · <b className="lab-bad">{pad(m.number)}</b></td>
    <td className="lab-killers">{m.killers.map(k=><div key={k.index}>{k.name} <span>{k.kind}【{k.values.join('、')}】</span></div>)}</td>
    <td>{m.killers.length===1?'可挽回':m.killers.length+' 项共同误杀，仍未中'}</td>
   </tr>)}</tbody>
  </table></div>:<p className="lab-note">当前范围内没有符合条件的误杀记录。</p>}
  {pages>1&&<div className="lab-actions"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>上一页</button>
   <PageJump page={page} pages={pages} onChange={setPage} label="误杀明细"/>
   <button className="secondary" disabled={page>=pages} onClick={()=>setPage(page+1)}>下一页</button></div>}
 </>;
}
