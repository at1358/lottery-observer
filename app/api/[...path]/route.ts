import {costLedgerState,saveCostSettings,saveCostEntry,voidCostEntry,refreshCostLedger} from '../../../lib/cost-ledger-service';
import {deletePlan} from '../../../lib/plan-lifecycle';
import {saveRankingSelection} from '../../../lib/ranking-selection-service';
import {readZodiacRanking,saveZodiacRanking,deleteZodiacRanking} from '../../../lib/ranking-zodiac-service';
import {refreshProbabilityForecasts} from '../../../lib/probability-forecast-service';
import {getChatGPTUser} from '../../chatgpt-auth';
import * as svc from '../../../lib/service';
import * as account from '../../../lib/accounts';
import * as manage from '../../../lib/manage';
import {purgeTrash} from '../../../lib/trash-purge-service';
import {exportBackup} from '../../../lib/backup';
import {readNumberReference,saveNumberReference} from '../../../lib/reference-service';
import {pushState,savePush,testPush,sendLatestDraw} from '../../../lib/wecom';
import {combinationState,recalculateCombinationHistory,saveCombination,saveCombinationPush,calculateCombination,previewCombination,pushCombination,scheduledCombinations} from '../../../lib/combination-service';
import {readSourceDefinitions} from '../../../lib/source-definition-service';
import {readSourceAlerts,previewSourceAlert,saveSourceAlert,archiveSourceAlert,sendSourceAlert} from '../../../lib/source-alert-service';
import {readCustomMaterials,saveCustomMaterial,refreshCustomMaterial,saveCustomMaterialSchedule,scheduledCustomMaterials} from '../../../lib/custom-material-service';
import {readSimulations,saveSimulation,refreshSimulation,saveSimulationSelection,simulationCandidates,scheduledSimulations} from '../../../lib/simulation-service';
import {withApiAccess,tenantRuntime} from '../../../lib/tenant-access';
export const dynamic='force-dynamic';
async function handle(request:Request,context:any){
 const url=new URL(request.url);const path=url.pathname.replace(/^\/api\//,'');
 try{
  // /tick is a shared updater behind this owner-private Site's platform access boundary.
  // All browser data and mutations additionally require visitor identity.
  const publicAuth=['auth/login','auth/bootstrap','auth/logout'];
  if(!tenantRuntime()){
   if(['tick','service'].includes(path))await account.authorizeService(request);
   else if(!publicAuth.includes(path))await account.requirePrincipal(request.method!=='GET'&&path!=='account/password',path.startsWith('users')||path==='settings'||path==='backup'||path==='trash/purge'||(path.startsWith('number-reference')||path.startsWith('wecom/')||path.startsWith('source-alerts/'))&&request.method!=='GET');
  }
  if(request.method==='GET'){
   if(path==='state')return Response.json(await svc.state(url.searchParams),{headers:{'Cache-Control':'no-store'}});
   if(path==='ranking/zodiacs')return Response.json(await readZodiacRanking(url.searchParams),{headers:{'Cache-Control':'no-store'}});
   if(path==='wecom')return Response.json(await pushState(),{headers:{'Cache-Control':'no-store'}});
   if(path==='source-alerts')return Response.json(await readSourceAlerts(),{headers:{'Cache-Control':'no-store'}});
   if(path==='combinations')return Response.json(await combinationState(url.searchParams.get('plan')||undefined,url.searchParams.get('issue')||undefined),{headers:{'Cache-Control':'no-store'}});
   if(path==='custom-materials')return Response.json(await readCustomMaterials(url.searchParams),{headers:{'Cache-Control':'no-store'}});
   if(path==='cost-ledger')return Response.json(await costLedgerState(url.searchParams),{headers:{'Cache-Control':'no-store'}});
   if(path==='simulations')return Response.json(await readSimulations(url.searchParams),{headers:{'Cache-Control':'no-store'}});
   if(path==='simulations/candidates')return Response.json(await simulationCandidates(url.searchParams.get('combination')||''),{headers:{'Cache-Control':'no-store'}});
   if(path==='source-definition')return Response.json(await readSourceDefinitions(url.searchParams.get('source')||'',url.searchParams.get('year')),{headers:{'Cache-Control':'no-store'}});
   if(path==='history')return Response.json(await svc.history(url.searchParams.get('id')||''));
   if(path==='users')return Response.json(await account.users());
   if(path==='number-reference')return Response.json(await readNumberReference(url.searchParams.get('year')),{headers:{'Cache-Control':'no-store'}});
   if(path==='backup')return Response.json(await exportBackup(),{headers:{'Cache-Control':'no-store','Content-Disposition':'attachment; filename="period-observer-backup.json"'}});
   if(path==='snapshot'){
    const s=await svc.snapshot(url.searchParams.get('source')||'');if(!s)return new Response('尚无网页快照，请先执行在线采集',{status:404});
    const csp="default-src 'none'; style-src 'unsafe-inline' https: http:; img-src data: https: http:; font-src https:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox";
    return new Response(s.html,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});
   }
   return Response.json({error:'接口不存在'},{status:404});
  }
  const origin=request.headers.get('origin');if(!tenantRuntime()&&origin&&origin!==url.origin)return Response.json({error:'请求来源不匹配'},{status:403});
  if(Number(request.headers.get('content-length')||0)>1500000)return Response.json({error:'输入内容过大'},{status:413});
  const body:any=await request.json();let result:any;
  switch(path){
   case 'auth/login':case 'auth/bootstrap':{const r=await(path==='auth/login'?account.login(body,request):account.bootstrap(body,request));return Response.json({user:r.user},{headers:{'Set-Cookie':r.cookie,'Cache-Control':'no-store'}});}
   case 'auth/logout':return Response.json({signedOut:true},{headers:{'Set-Cookie':await account.logout(request),'Cache-Control':'no-store'}});
   case 'users/create':result=await account.createUser(body);break;
   case 'number-reference/preview':result=await svc.previewNumberReference(body);break;
   case 'number-reference/save':{for(const value of [body.url,body.contentUrl])if(value)svc.checkUrl(value);result=await saveNumberReference(body);break;}
   case 'users/update':result=await account.updateUser(body);break;
   case 'account/password':result=await account.changePassword(body);break;
   case 'sources/delete':result=await manage.deleteSources(body);break;
   case 'ranking/selection':result=await saveRankingSelection(body);break;
   case 'ranking/zodiacs/save':result=await saveZodiacRanking(body);break;
   case 'ranking/zodiacs/delete':result=await deleteZodiacRanking(body);break;
   case 'probability-forecasts/refresh':result=await refreshProbabilityForecasts(true);break;
   case 'sources/schedule':result=await svc.saveSourceSchedules(body);break;
   case 'sources/crawl':result=await svc.crawlBatchSource(body);break;
   case 'records/delete':result=await manage.deleteRecords(body);break;
   case 'folders/save':result=await manage.saveFolder(body);break;
   case 'folders/move':result=await manage.move(body);break;
   case 'folders/reorder':result=await manage.reorder(body);break;
   case 'folders/delete':result=await manage.deleteFolder(body);break;
   case 'trash/restore':result=await manage.restore(body.id);break;
   case 'trash/purge':result=await purgeTrash(body);break;
   case 'preview':{const p=await svc.previewSource(body);result={kind:p.kind,selector:p.selector,contentUrl:p.url,identity:p.identity,relocated:p.relocated,followedPages:p.followedPages,navigation:p.navigation,rows:p.rows.slice(0,10),total:p.rows.length};break;}
   case 'source':result=await svc.saveSource(body);break;
   case 'recheck':result=await svc.recheckResults(body);break;
   case 'wecom/save':result=await savePush(body);break;
   case 'wecom/test':result=await testPush();break;
   case 'wecom/send':result=await sendLatestDraw(true);break;
   case 'source-alerts/preview':result=await previewSourceAlert(body);break;
   case 'source-alerts/save':result=await saveSourceAlert(body);break;
   case 'source-alerts/delete':result=await archiveSourceAlert(body);break;
   case 'source-alerts/restore':result=await archiveSourceAlert(body,true);break;
   case 'source-alerts/send':result=await sendSourceAlert(body);break;
   case 'combinations/delete':result=await deletePlan('combination',body);break;
   case 'simulations/delete':result=await deletePlan('simulation',body);break;
   case 'combinations/save':{const actor=await account.requirePrincipal(true);result=await saveCombination(body,actor.canManagePush??actor.role==='admin');break;}
   case 'combinations/preview':result=await previewCombination(body);break;
   case 'combinations/recalculate':result=await recalculateCombinationHistory(body);break;
   case 'combinations/calculate':result=await calculateCombination(body);break;
   case 'combinations/push-config':await account.requirePrincipal(true,true);result=await saveCombinationPush(body);break;
   case 'combinations/send':await account.requirePrincipal(true);result=await pushCombination(body);break;
   case 'custom-materials/save':result=await saveCustomMaterial(body);break;
   case 'custom-materials/recheck':{const r=await refreshCustomMaterial(body.id);result={stats:r.stats,lastCheckedAt:r.lastCheckedAt};break;}
   case 'cost-ledger/settings':result=await saveCostSettings(body,await account.requirePrincipal(true));break;
   case 'cost-ledger/entry':result=await saveCostEntry(body,await account.requirePrincipal(true));break;
   case 'cost-ledger/void':result=await voidCostEntry(body,await account.requirePrincipal(true));break;
   case 'cost-ledger/recalculate':result=await refreshCostLedger('manual');break;
   case 'simulations/save':result=await saveSimulation(body);break;
   case 'simulations/recalculate':{const r=await refreshSimulation(body.id);result={stats:r.stats,lastCheckedAt:r.lastCheckedAt};break;}
   case 'simulations/selection':result=await saveSimulationSelection(body);break;
   case 'source-toggle':result=await svc.toggleSource(body.id,body.enabled===true);break;
   case 'crawl':result=await svc.crawl(body.id,body.text);break;
   case 'draw':result=await svc.saveDraw(body);break;
   case 'draw-sync':result=await svc.syncDraws();break;
   case 'history-sync':result=await svc.syncHistory(body.year);break;
   case 'tick':result=await svc.tick();break;
   case 'service':{
    if(body.operation==='configureDrawSource'){if(body.value.url)svc.checkUrl(body.value.url);await svc.putSetting('drawSource',body.value);result={saved:true};}
    else if(body.operation==='readStatus'){result=await svc.state(new URLSearchParams(body.query||{}));}
    else if(body.operation==='sourceAlerts'){result=await readSourceAlerts();}
    else if(body.operation==='configureSourceAlert'){result=await saveSourceAlert(body.value);}
    else if(body.operation==='configureDrawSchedule')result=await svc.saveDrawSchedule(body.value);
    else if(body.operation==='configureSource'){const source=(await svc.state(new URLSearchParams())).sources.find((s:any)=>s.id===body.id);if(!source)throw Error('栏目不存在');result=await svc.saveSource({...source,...body.value,id:source.id,collectNow:body.value.collectNow!==false});}
    else if(body.operation==='combinationHistory')result=await combinationState(body.id);
    else if(body.operation==='customMaterials')result=await readCustomMaterials(new URLSearchParams(body.query||{}));
    else if(body.operation==='configureCustomMaterial')result=await saveCustomMaterial(body.value);
    else if(body.operation==='configureCustomMaterialSchedule')result=await saveCustomMaterialSchedule(body.value);
    else if(body.operation==='runCustomMaterialUpdate')result=await scheduledCustomMaterials();
    else if(body.operation==='runProbabilityForecasts')result=await refreshProbabilityForecasts();
    else if(body.operation==='simulations')result=await readSimulations(new URLSearchParams(body.query||{}));
    else if(body.operation==='refreshSimulation'){const r=await refreshSimulation(body.id,'repair');result={stats:r.stats,lastCheckedAt:r.lastCheckedAt};}
    else if(body.operation==='recalculateCombination')result=await recalculateCombinationHistory(body);
    else if(body.operation==='configureCombination')result=await saveCombination(body.value,true);
    else if(body.operation==='configureSimulation')result=await saveSimulation(body.value);
    else if(body.operation==='runSimulations')result=await scheduledSimulations();
    else if(body.operation==='syncDraws')result=await svc.syncDraws();
    else if(body.operation==='syncHistory')result=await svc.syncHistory(body.year,body.url);
    else if(body.operation==='recheck')result=await svc.recheckResults(body);
    else if(body.operation==='crawlSource')result=await svc.crawl(body.id);
    else if(body.operation==='runCombinations')result=await scheduledCombinations();
    else if(body.operation==='runDrawUpdate'){result=await svc.scheduledDrawUpdate();await svc.finalizeCollections();}
    else if(body.operation==='previewSource'){const p=await svc.previewSource(body.source);result={kind:p.kind,total:p.rows.length,contentUrl:p.url,identity:p.identity,relocated:p.relocated,followedPages:p.followedPages,navigation:p.navigation,first:p.rows[0],last:p.rows.at(-1)};}
    else throw Error('未知后台操作');break;
   }
   case 'revise':result=await svc.revise(body.id,body.raw,body.kind);break;
   case 'settings':{
    if(body.key==='collectionSchedule'){result=await svc.saveCollectionSchedule(body.value);break;}
    if(body.key==='drawSchedule'){result=await svc.saveDrawSchedule(body.value);break;}
    if(body.key==='customMaterialSchedule'){result=await saveCustomMaterialSchedule(body.value);break;}
    if(!['rules','drawSource','historySource','overviewDisplay'].includes(body.key))throw Error('未知设置');
    if(body.key==='overviewDisplay'&&(![10,20,50].includes(body.value.range)||!['line','area'].includes(body.value.chart)||typeof body.value.showLoss!=='boolean'))throw Error('图表配置无效');
    if(body.key==='drawSource'&&body.value.url)svc.checkUrl(body.value.url);
    if(body.key==='historySource'){svc.checkUrl(body.value.url);if(!Number.isInteger(Number(body.value.year))||body.value.year<2000||body.value.year>2100)throw Error('请选择有效的历史年份');}
    await svc.putSetting(body.key,body.value);result={saved:true};break;
   }
   default:return Response.json({error:'接口不存在'},{status:404});
  }
  return Response.json(result,{headers:{'Cache-Control':'no-store'}});
 }catch(e:any){return Response.json({error:e.message||'操作失败'},{status:e.status||400});}
}
const authorized=(request:Request,context:Parameters<typeof handle>[1])=>withApiAccess(request,scoped=>handle(scoped,context));
export const GET=authorized;export const POST=authorized;
