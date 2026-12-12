'use client';
import {useCallback,useEffect,useState} from 'react';
import {Plus,Pencil,RefreshCw,Trash2,X} from 'lucide-react';
import {PermissionButton,usePermissions} from './permission-controls';
import {workspaceHref} from './mobile-navigation';
import PageJump from './page-jump';
import './ranking-zodiac.css';

type Plan={id:string;name:string;year:number;count:number;position?:'top'|'bottom'};
type Period={year:number;issue:string};
type Selected={id:string;name:string;rank:number;killZodiac:string|null;stats:{currentStreak:number;rate:number|null}};
type Row={year:number;issue:string;rankingThrough:string|null;selected:Selected[];killZodiacs:string[];killNumbers:number[]|null;ready:boolean;actualNumber:number|null;actualZodiac:string|null;status:string;reason:string};
type Result={plan:Plan;period:{issue:string|null};columnCount:number;rows:Row[];count:number;page:number;pageSize:number;stats:{total:number;win:number;loss:number;settled:number;rate:number|null;errorRate:number|null;latestWin:Period|null;latestLoss:Period|null;currentStreak:number;pending:number;review:number}};
type State={plans:Plan[];revision:string;result:Result|null};
type Props={api:(path:string,data?:unknown,signal?:AbortSignal)=>Promise<unknown>;run:(name:string,fn:()=>Promise<unknown>)=>Promise<boolean>;busy?:boolean;readonly?:boolean;refreshVersion?:number};
const labels:Record<string,string>={win:'正确',loss:'错误',pending:'待开奖',review:'待补资料'};
const percent=(value:number|null)=>value===null?'—':value.toFixed(1)+'%';
const period=(value:Period|null)=>value?`${value.year} · ${value.issue}期`:'暂无';
const side=(plan:Pick<Plan,'position'>)=>plan.position==='top'?'头部':'底部';
const numbers=(values:number[])=>values.map(n=>String(n).padStart(2,'0')).join(' · ');

export default function RankingZodiacPanel({api,run,busy=false,readonly=false,refreshVersion=0}:Props){
 const {can}=usePermissions(),editable=!readonly&&can('ranking.edit');
 const [data,setData]=useState<State|null>(null),[id,setId]=useState(''),[status,setStatus]=useState(''),[page,setPage]=useState(1),[error,setError]=useState('');
 const [editor,setEditor]=useState<{id?:string;name:string;count:number;year:number;position?:'top'|'bottom'}|null>(null),[deleting,setDeleting]=useState<Plan|null>(null);
 const request=useCallback(async(signal?:AbortSignal)=>{
  const query=new URLSearchParams({page:String(page),status});if(id)query.set('plan',id);
  return await api('ranking/zodiacs?'+query,undefined,signal) as State;
 },[api,id,page,status]);
 const load=useCallback(async()=>{const value=await request();setData(value);setError('');},[request]);
 useEffect(()=>{const controller=new AbortController();request(controller.signal).then(value=>{if(!controller.signal.aborted){setData(value);setError('');}}).catch(error=>{if(!controller.signal.aborted)setError(error.message);});return()=>controller.abort();},[request,refreshVersion]);
 const result=data?.result,stats=result?.stats,pages=result?Math.max(1,Math.ceil(result.count/result.pageSize)):1;
 function create(){setEditor({name:'头部3栏 · 杀肖统计',position:'top',count:3,year:new Date(Date.now()+8*3600000).getUTCFullYear()});}
 return <div className="ranking-zodiac">
  <section className="panel zodiac-toolbar"><div><h2>杀肖组合统计</h2><p>每期自动取自创杀肖排行头部或底部的 N 个栏目，栏目会随历史表现变化。</p></div><div className="zodiac-actions"><button className="secondary" disabled={busy} onClick={()=>run('重新统计',()=>load())}><RefreshCw size={15}/>重新统计</button>{editable&&<PermissionButton point="ranking.edit" className="primary" disabled={busy||!data} onClick={create}><Plus size={15}/>新增杀肖统计</PermissionButton>}</div></section>
  <p className="zodiac-method">第 n 期使用截至 n−1 期已知结果的排行，按现有“当前连对 → 历史正确率 → 名称”排序，按方案取头部或底部 N 栏。杀肖合并去重，开奖未命中所杀生肖算正确。历史按当前统计范围与规则回算；缺资料、待开奖不计正确率。此处历史正确率不代表未来概率。</p>
  {error&&<p className="source-error" role="alert">{error}</p>}
  {!data&&!error&&<p className="muted" role="status">正在读取历史统计…</p>}
  {data&&data.plans.length>0&&<section className="panel zodiac-plan-select"><label>统计方案<select aria-label="选择杀肖统计方案" value={id||result?.plan.id||''} disabled={busy} onChange={e=>{setId(e.target.value);setPage(1);setStatus('');}}>{data.plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.year}年 · {side(plan)}{plan.count}栏</option>)}</select></label>{editable&&result&&<div className="zodiac-actions"><PermissionButton point="ranking.edit" className="secondary" disabled={busy} onClick={()=>setEditor({...result.plan})}><Pencil size={14}/>编辑统计</PermissionButton><PermissionButton point="ranking.edit" className="secondary danger-text" disabled={busy} onClick={()=>setDeleting(result.plan)}><Trash2 size={14}/>删除统计</PermissionButton></div>}</section>}
  {result&&stats&&<>
   <div className="zodiac-stat-grid">{[
    ['正确期数',`${stats.win} 期`,'teal'],['错误期数',`${stats.loss} 期`,'danger-text'],['正确率',percent(stats.rate),'teal'],['错误率',percent(stats.errorRate),'danger-text'],['最近正确期号',period(stats.latestWin),'teal'],['最近错误期号',period(stats.latestLoss),'danger-text'],['当前连对',`${stats.currentStreak} 期`,'teal'],['有效核验 / 总期数',`${stats.settled} / ${stats.total}`,''],
   ].map(([label,value,color])=><article className="panel" key={label}><span>{label}</span><strong className={color}>{value}</strong></article>)}</div>
   <section className="panel zodiac-history"><div className="panel-heading"><div><h2>{result.plan.name}</h2><p>{result.plan.year}年 · 当前统计范围 {result.columnCount} 栏 · 每期取{side(result.plan)} {result.plan.count} 栏 · 待开奖 {stats.pending} 期 · 待补资料 {stats.review} 期</p></div><label>核验结果<select aria-label="杀肖统计核验筛选" value={status} disabled={busy} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">全部结果</option>{Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label></div>
    <div className="table-scroll"><table><thead><tr><th>目标期数 / 排行依据</th><th>本期选中的排行栏目</th><th>合并杀肖 / 对应号码</th><th>实际开奖</th><th>核验结果</th></tr></thead><tbody>{result.rows.map(row=><tr key={row.issue}><td data-label="目标期数"><strong>{row.year} · {row.issue}期</strong><small className="cell-sub">排行截至 {row.rankingThrough?row.rankingThrough+'期':'尚无前期结果'}</small></td><td className="zodiac-selected" data-label="选中栏目">{row.selected.map(item=><div key={item.id}><a className="text-link" href={workspaceHref('/self-materials/'+encodeURIComponent(item.id))}>{item.name}</a><span>杀 {item.killZodiac||'待补'} · 排名 {item.rank}/{result.columnCount} · 当时连对 {item.stats.currentStreak} 期</span></div>)}</td><td className="zodiac-values" data-label="合并杀肖">{row.ready?<><strong>杀 {row.killZodiacs.join(' · ')}</strong><small className="cell-sub">{row.selected.length}栏合并为{row.killZodiacs.length}肖</small><p>{row.killNumbers?numbers(row.killNumbers):'号码对照待补，仍可按实际生肖核验'}</p></>:<span className="muted">资料未齐，暂不计算</span>}</td><td data-label="实际开奖">{row.actualNumber?<strong>{row.actualZodiac||'生肖待补'} {String(row.actualNumber).padStart(2,'0')}</strong>:<span className="muted">尚无开奖</span>}</td><td className="zodiac-reason" data-label="核验结果"><span className={'badge '+row.status}><i/>{labels[row.status]}</span><small className="cell-sub">{row.reason}</small></td></tr>)}</tbody></table></div>
    {!result.rows.length&&<div className="empty"><h3>暂无符合条件的期数</h3><p>等待本年度资料与开奖，或调整核验筛选。</p></div>}
    <div className="zodiac-pagination"><span>共 {result.count} 期</span><button className="secondary" disabled={busy||result.page<=1} onClick={()=>setPage(result.page-1)}>上一页</button><PageJump page={result.page} pages={pages} onChange={setPage} busy={busy} label="杀肖统计"/><button className="secondary" disabled={busy||result.page>=pages} onClick={()=>setPage(result.page+1)}>下一页</button></div>
   </section>
  </>}
  {data&&!data.plans.length&&<section className="panel empty"><h3>创建第一个杀肖统计</h3><p>例如选择头部3栏或底部3栏，逐期动态生成杀肖并统计历史正确率。</p>{editable&&<PermissionButton point="ranking.edit" className="primary" onClick={create}><Plus size={15}/>新增杀肖统计</PermissionButton>}</section>}
  {editor&&editable&&<div className="modal-cover"><section className="modal zodiac-editor" role="dialog" aria-modal="true" aria-label="杀肖统计设置"><header><h2>{editor.id?'编辑':'新增'}杀肖统计</h2><button className="icon-button" aria-label="关闭杀肖统计设置" disabled={busy} onClick={()=>setEditor(null)}><X size={20}/></button></header><form onSubmit={async e=>{e.preventDefault();const saved=await run('保存杀肖统计',async()=>{const value=await api('ranking/zodiacs/save',{...editor,revision:data?.revision}) as {id:string};setId(value.id);setPage(1);setStatus('');});if(saved)setEditor(null);}}><div className="modal-body"><label>统计名称<input value={editor.name} maxLength={60} required onChange={e=>setEditor({...editor,name:e.target.value})}/></label><label>统计年份<input type="number" min={2000} max={2100} required value={editor.year} onChange={e=>setEditor({...editor,year:Number(e.target.value)})}/></label><label>每期选取位置<select aria-label="排行选取位置" value={editor.position||'bottom'} onChange={e=>setEditor({...editor,position:e.target.value as 'top'|'bottom'})}><option value="top">头部（排名靠前）</option><option value="bottom">底部（排名靠后）</option></select></label><label>选取栏目数量<input aria-label="选取栏目数量" type="number" min={1} max={12} required value={editor.count} onChange={e=>setEditor({...editor,count:Number(e.target.value)})}/></label><p>可设1–12栏，例如头部2栏、头部3栏或底部4栏。沿用自创杀肖汇总当前纳入的栏目；不固定栏目，同生肖合并去重。删除统计只移除本方案。</p></div><div className="modal-footer"><PermissionButton point="ranking.edit" className="primary" disabled={busy}>保存并统计历史</PermissionButton></div></form></section></div>}
  {deleting&&editable&&<div className="modal-cover"><section className="modal" role="dialog" aria-modal="true" aria-label="确认删除杀肖统计"><header><h2>删除统计方案</h2><button className="icon-button" disabled={busy} onClick={()=>setDeleting(null)} aria-label="取消删除"><X size={20}/></button></header><div className="modal-body"><p>删除“{deleting.name}”的统计方案？自创栏目、开奖和原始记录仍保留。</p></div><div className="modal-footer"><PermissionButton point="ranking.edit" className="danger-button" disabled={busy} onClick={async()=>{const removed=await run('删除杀肖统计',()=>api('ranking/zodiacs/delete',{id:deleting.id,revision:data?.revision}));if(removed){setDeleting(null);setId('');setPage(1);}}}>确认删除统计</PermissionButton></div></section></div>}
 </div>;
}
