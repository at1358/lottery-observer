import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
import * as defaults from '../../lib/legacy-defaults.mjs';
import * as probability from '../../lib/probability-forecast.mjs';
import {customMaterialSchedulePlan} from '../../lib/custom-material-schedule.mjs';
import {nextScheduledRun} from '../../lib/schedule.mjs';
import {collectionWindowOpen,nextCollectionDay} from '../../lib/collection-retry.mjs';
import {emptyTenantSetting} from '../../lib/tenancy/settings-registry.mjs';

function functions(file,names){
  const source=ts.createSourceFile(file,readFileSync(new URL('../../lib/'+file,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
  const declarations=source.statements.filter(node=>ts.isFunctionDeclaration(node)&&names.includes(node.name?.text));
  if(declarations.length!==names.length)throw Error('Scheduler test entry points changed');
  return ts.transpileModule(declarations.map(node=>node.getText(source).replace(/^export\s+/,'')).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
}
const code=functions('service.ts',['scheduledDrawUpdate','dailyDrawUpdate','collectDueSources','tick'])
  +functions('custom-material-service.ts',['customMaterialAutomation','scheduledCustomMaterials'])
  +functions('probability-forecast-service.ts',['refreshProbabilityForecasts'])
  +'\n({tick});';

// Execute the real tick and all default-enabled schedulers. External collection
// and domain recomputation are recorders; no HTTP, robot or production adapter.
// SQLite migration is tested separately: callers supply settings read from the
// actual legacy database and actual upgraded default-tenant database.
export function schedulerHarness(initial,at,{freshTenant=false,historyFailure=false}={}){
  const stored=new Map(initial),events={history:[],crawl:[],custom:[],jobs:[]},RealDate=Date;
  class Clock extends RealDate{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
  const stamp=()=>new RealDate(at).toISOString();
  const source={id:'source',name:'source',year:2026,kind:'15码',enabled:1,cutoff_time:'21:35',schedule_mode:'inherit',next_run:null};
  const plan={id:'column',name:'column',year:2026,type:'manual-kill',revision:'original'};
  async function read(key,fallback=null){
    if(stored.has(key))return JSON.parse(stored.get(key));
    return freshTenant?emptyTenantSetting(key)??fallback:fallback;
  }
  const put=async(key,value)=>{stored.set(key,JSON.stringify(value));};
  async function list(sql,...args){
    if(sql.includes('FROM settings WHERE key=?'))return stored.has(args[0])?[{value:stored.get(args[0])}]:[];
    if(sql.includes("key='drawScheduleState'"))return stored.has('drawScheduleState')?[{value:stored.get('drawScheduleState')}]:[];
    if(sql.includes('FROM settings WHERE key LIKE')){
      if(sql.includes('customMaterialPlan:'))return freshTenant?[]:[{value:JSON.stringify(plan)}];
      return [];
    }
    if(sql.includes('FROM predictions')||sql.includes('FROM collection_periods')||sql.includes('FROM draws'))return [];
    if(sql.includes('FROM sources')){
      const due=!freshTenant&&(!source.next_run||source.next_run<=stamp());
      if(sql.includes('COUNT(*)'))return [{count:due?1:0}];
      return freshTenant?[]:sql.includes('next_run')?(due?[source]:[]):[source];
    }
    throw Error('Unmapped read in tick regression: '+sql);
  }
  async function run(sql,...args){
    if(sql.includes('INTO settings')||sql.startsWith('UPDATE settings')){
      let key,value;
      if(sql.startsWith('UPDATE settings')){
        const literal=sql.match(/key='([^']+)'/);key=literal?literal[1]:args[1];value=args[0];
        if(sql.includes('AND value=?')&&stored.get(key)!==args[literal?1:2])return {meta:{changes:0}};
      }else{
        [key,value]=args;
        if(sql.includes('WHERE EXISTS')&&stored.get(args[2])!==args[3])return {meta:{changes:0}};
        if(sql.includes('CAST(settings.value')&&Number(stored.get(key)||0)>args[2])return {meta:{changes:0}};
      }
      stored.set(key,value);return {meta:{changes:1}};
    }
    if(sql.startsWith('UPDATE sources')){source.next_run=args[0];return {meta:{changes:1}};}
    if(sql.includes('INTO jobs')){events.jobs.push({name:args[1],status:args[2],count:args[4]});return {meta:{changes:1}};}
    throw Error('Unmapped write in tick regression: '+sql);
  }
  const context={
    ...defaults,...probability,Date:Clock,Map,Set,JSON,Object,Number,String,Array,Promise,URL,crypto:webcrypto,
    tickPhase:()=> 'full',tickShouldYield:()=>false,tickCheckpoint:()=>{},
    currentKey:'probabilityForecastCurrent',runtimeKey:'probabilityForecastRuntime',leaseKey:'probabilityForecastLease',
    now:stamp,stamp,setting:read,getSetting:(key,fallback={})=>read(key,fallback),put,putSetting:put,list,run,
    stmt:(sql,...args)=>({sql,args}),db:()=>({batch:items=>Promise.all(items.map(item=>run(item.sql,...item.args)))}),
    rowsKey:id=>'customMaterialRows:'+id,
    forecastSchedule:(runtime,time=at,config)=>probability.forecastSchedule(runtime,time,config),
    customMaterialSchedulePlan:(input,runtime)=>customMaterialSchedulePlan(input,runtime,at),
    nextScheduledRun:schedule=>nextScheduledRun(schedule,at),collectionWindowOpen,
    nextCollectionDay:(item,schedule)=>nextCollectionDay(item,schedule,at),
    customMaterialSummaries:async()=>freshTenant?[]:[plan],
    refreshCustomMaterial:async id=>{events.custom.push(id);return {rows:[]};},
    buildCustomMaterial:()=>({rows:[]}),rulesWithReference:()=>({}),effectivePrediction:row=>row,evaluate:()=>({status:'review'}),
    syncDraws:async()=>{throw Error('No live JSON source was configured');},
    syncHistory:async()=>{const config=await read('historySource',defaults.DEFAULT_HISTORY);events.history.push(structuredClone(config));if(historyFailure)throw Error('mock history unavailable');return {count:1};},
    crawl:async id=>{events.crawl.push({id,interval:(await read('collectionSchedule',defaults.DEFAULT_SCHEDULE)).interval});source.next_run=new RealDate(at+3600000).toISOString();},
    ensureRecommendationHistory:async()=>{},finalizeCollections:async()=>({failed:0}),
    refreshPendingPush:async()=>{},sendLatestDraw:async()=>({skipped:true}),
    scheduledCombinations:async()=>({calculated:0,pushed:0,failed:0}),refreshStaleSimulationResults:async()=>({checked:0,failed:0}),
    scheduledSimulations:async()=>({checked:0,failed:0}),scheduledCostLedger:async()=>({checked:0,skipped:true}),scheduledSourceAlerts:async()=>({sent:0,failed:0}),
    log:async()=>{},
  };
  const {tick}=runInNewContext(code,context);
  return {tick,events,stored,read};
}
