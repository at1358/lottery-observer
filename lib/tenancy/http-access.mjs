import {GET_POLICY,POST_POLICY,OPERATION_POLICY,SETTINGS_POLICY,VIEW_MENU,PLATFORM_POLICY} from './route-policy.mjs';
import {validateContext,contextIdentity,serviceContext,denied,audit} from './context.mjs';
import {withTenantRequest,withIdentityRequest} from './request-context.mjs';
import {equal} from '../password.mjs';
import {publicTarget} from './ssrf.mjs';
import {PRIVATE_TABLES} from './tables.mjs';
import {stateFields} from './state-fields.mjs';
import {createTickCoordinator} from './tick-coordinator.mjs';
import {maintainPlatform} from './platform-maintenance.mjs';

const tenantFields=new Set(['tenant','tenantid','activetenantid','userkind','authrevision','contextrevision','permissionoverrides','templateid','permissions','role','viewmode']);
const normalized=key=>key.toLowerCase().replace(/[_-]/g,'');
function antiForgery(request,body,identity){
  if(identity.service)return;
  if(identity.superadmin){
    const path=new URL(request.url).pathname;
    if(path.includes('/platform/')||path.includes('/users/'))return;
    const targets=[request.headers.get('x-tenant-id'),new URL(request.url).searchParams.get('tenant_id'),body.tenant_id,body.tenantId].filter(value=>value!==null&&value!==undefined);
    if(targets.some(value=>value!==identity.tenantId))throw denied('请先明确切换到目标租户');
    return;
  }
  for(const [key] of request.headers)if(/^(x-)?(tenant($|-)|user-id$|role$|permissions$|workspace$)/i.test(key))throw denied('不能指定身份或租户请求头');
  for(const [key] of new URL(request.url).searchParams)if(tenantFields.has(normalized(key)))throw denied('不能指定租户或身份参数');
  const walk=(value,depth=0)=>{
    if(depth>30)throw denied('请求嵌套过深');
    if(!value||typeof value!=='object')return;
    for(const [key,item] of Object.entries(value)){
      if(tenantFields.has(normalized(key))||key==='workspace'&&depth>0)throw denied('不能指定租户或身份字段');
      walk(item,depth+1);
    }
  };walk(body);
}
export function createHttpAccess(db,accounts,config){
  const ticks=createTickCoordinator(db);
  function own(identity,table,id){
    if(!PRIVATE_TABLES.includes(table)||table==='settings')throw denied('资源类型未登记');
    if(typeof id!=='string'||!id||id.length>1024)throw denied('记录不存在',404);
    const row=db.prepare(`SELECT * FROM ${table} WHERE tenant_id=? AND id=?`).get(identity.tenantId,id);
    if(!row)throw denied('记录不存在',404);return row;
  }
  function setting(identity,key){const row=db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(identity.tenantId,key);return row?JSON.parse(row.value):null;}
  function plan(identity,type,id){const value=setting(identity,type+'Plan:'+id);if(!value)throw denied('方案不存在',404);return value;}
  function comboMenu(identity,input,query){
    const id=input.id||query.get('plan')||query.get('combination');
    const stored=id?plan(identity,'combination',id):null;
    const requested=input.workspace||query.get('workspace');
    const workspace=stored?.workspace||'combinations';
    if(stored&&requested&&requested!==(workspace==='quick'?'quick':'combinations'))throw denied('不能伪造方案workspace');
    if(requested&&!['quick','combinations'].includes(requested))throw denied('workspace无效');
    return (stored?workspace:requested)==='quick'?'quick':'combinations';
  }
  function permission(policy,identity,input,query){
    if(!policy?.startsWith('@'))return policy;
    if(policy==='@state'){const menu=VIEW_MENU[query.get('view')||'overview'];if(!menu)throw denied('菜单不存在',404);return menu==='platform'?'platform':menu+'.'+(['csv','export-json'].includes(query.get('format'))?'export':'view');}
    if(policy==='@setting'){const point=SETTINGS_POLICY[input.key];if(!point)throw denied('不允许写入此设置键');return point;}
    if(policy.startsWith('@combination.'))return comboMenu(identity,input,query)+'.'+(policy.endsWith('.save')?(input.id?'edit':'create'):policy.split('.')[1]);
    if(policy==='@reference.save')return 'reference.'+(setting(identity,'numberReference:'+input.year)?'edit':'create');
    if(policy==='@cost.save')return 'cost.'+(setting(identity,'costLedger')?'edit':'create');
    if(policy==='@cost.entry')return 'cost.'+(input.id?'edit':'create');
    if(policy==='@cost.void')return input.voided===false?'cost.restore':'cost.delete';
    if(policy==='@draw.save')return 'draws.'+(db.prepare('SELECT id FROM draws WHERE tenant_id=? AND year=? AND issue=?').get(identity.tenantId,Number(input.year),String(input.issue).padStart(3,'0'))?'edit':'create');
    const type=policy.slice(1).split('.')[0],menu={source:'sources',folder:'directory',alert:'alerts',custom:'custom',simulation:'simulation'}[type];
    if(!menu)throw denied('权限策略未登记');return menu+'.'+(input.id?'edit':'create');
  }
  function references(identity,path,input,query){
    if(typeof input.source==='string'&&input.source)own(identity,'sources',input.source);
    if(query.get('source'))own(identity,'sources',query.get('source'));
    if(query.get('folder'))own(identity,'folders',query.get('folder'));
    if(path==='history'&&query.get('id'))own(identity,'predictions',query.get('id'));
    if(path==='custom-materials'&&query.get('material'))plan(identity,'customMaterial',query.get('material'));
    if(path==='simulations'&&query.get('plan'))plan(identity,'simulation',query.get('plan'));
    if(path==='cost-ledger'&&query.get('history')&&!setting(identity,'costLedger')?.entries?.some(row=>row.id===query.get('history')))throw denied('成本记录不存在',404);
    if(query.get('plan')&&path==='combinations')plan(identity,'combination',query.get('plan'));
    if(path==='simulations/candidates')plan(identity,'combination',query.get('combination'));
    const batches={ 'sources/delete':'sources','sources/schedule':'sources','sources/crawl':'sources','trash/purge':'trash',
      'folders/reorder':input.type==='source'?'sources':'folders','folders/move':input.type==='source'?'sources':'folders'};
    if(batches[path])for(const id of input.ids||[input.id].filter(Boolean))own(identity,batches[path],id);
    if(path==='records/delete')for(const id of input.ids||[])own(identity,String(id).startsWith('failed:')?'collection_periods':'predictions',String(id).replace(/^failed:/,''));
    if(path==='ranking/selection')for(const key of input.keys||[]){const [origin,...rest]=String(key).split(':');if(origin==='collected')own(identity,'sources',rest.join(':'));else if(origin==='custom')plan(identity,'customMaterial',rest.join(':'));else throw denied('资料不存在',404);}
    if(['cost-ledger/entry','cost-ledger/void'].includes(path)&&input.id&&!setting(identity,'costLedger')?.entries?.some(row=>row.id===input.id))throw denied('成本记录不存在',404);
    const singles={source:'sources','source-toggle':'sources',crawl:'sources',revise:'predictions','folders/save':'folders','folders/delete':'folders','trash/restore':'trash'};
    if(singles[path]&&input.id)own(identity,singles[path],input.id);
    if(path.startsWith('combinations/')&&input.id)plan(identity,'combination',input.id);
    if(path.startsWith('simulations/')&&input.id)plan(identity,'simulation',input.id);
    if(path.startsWith('custom-materials/')&&input.id)plan(identity,'customMaterial',input.id);
    if(path.startsWith('source-alerts/')&&input.id)plan(identity,'sourceAlert',input.id);
    const walk=value=>{if(!value||typeof value!=='object')return;for(const [key,item] of Object.entries(value)){
      if(item&&['sourceId','source_id','baseSourceId'].includes(key)&&typeof item==='string')own(identity,'sources',item);
      if(item&&['folderId','folder_id','parent_id'].includes(key))own(identity,'folders',item);
      if(item&&['materialId','customMaterialId','baseCustomMaterialId'].includes(key))plan(identity,'customMaterial',item);
      if(item&&key==='combinationId')plan(identity,'combination',item);
      walk(item);
    }};walk(input);
  }
  function additional(context,identity,path,input,query){
    const need=point=>validateContext(db,context,{permission:point,write:!point.endsWith('.view')});
    if(path==='trash/restore'||path==='trash/purge')for(const id of input.ids||[input.id].filter(Boolean)){
      const entry=own(identity,'trash',id);let menu={sources:'sources',folder:'directory',records:'materials',simulation:'simulation'}[entry.type];
      if(entry.type==='combination')menu=comboMenu(identity,{id:JSON.parse(entry.payload).id},new URLSearchParams());
      if(!menu)throw denied('未登记的回收站类型');need(menu+'.'+(path==='trash/restore'?'edit':'delete'));
    }
    if(path==='wecom/save'&&input.enabled)need('wecom.run');
    if(path==='source-alerts/save'&&input.enabled)need('alerts.run');
    if(path==='custom-materials/save')need('custom.run');
    if(path==='simulations/save'||path==='simulations/selection')need('simulation.run');
    if(path==='source-toggle'&&input.enabled)need('sources.run');
    if(path==='source'){
      const previous=input.id?own(identity,'sources',input.id):null;
      const enabled=input.enabled===undefined?previous?!!previous.enabled:true:input.enabled===true||input.enabled===1;
      const immediate=input.collectNow===true||input.collectNow===undefined&&!previous;
      if(enabled||immediate||input.url&&(input.text||input.sample))need('sources.run');
    }
    if(path==='sources/schedule'&&(input.ids||[]).some(id=>own(identity,'sources',id).enabled))need('sources.run');
    if(['folders/move','folders/reorder'].includes(path)&&input.type==='source')need('sources.edit');
    if(path==='settings'){
      if(input.key==='collectionSchedule'&&input.value?.enabled)need('sources.run');
      if(input.key==='drawSchedule'&&input.value?.enabled)need('draws.run');
      if(input.key==='customMaterialSchedule'&&input.value?.enabled)need('custom.run');
    }
    if(path==='combinations/push-config'||path==='combinations/save'&&input.push?.enabled)need('wecom.edit');
    if(path==='combinations/save'&&input.id){const old=plan(identity,'combination',input.id);if((old.workspace==='quick')!==(input.workspace==='quick'))throw denied('不能修改已存方案的workspace');if((old.push?.enabled||input.push?.enabled)&&JSON.stringify(old.push)!==JSON.stringify(input.push))need('wecom.edit');}
    if(path==='combinations/send'||path==='source-alerts/send')need('wecom.run');
    if(path==='simulations/candidates'||path==='simulations/save'&&input.combinationId){const id=query.get('combination')||input.combinationId;need(comboMenu(identity,{id},new URLSearchParams())+'.view');}
  }
  function redact(value,identity,path,menu,ok=true){
    const can=point=>identity.superadmin||identity.service||identity.permissions.includes(point);
    if(path==='state'&&ok){value.sourceCatalog=(value.sources||[]).map(s=>({id:s.id,name:s.name,kind:s.kind,year:s.year,folder_id:s.folder_id,stats:s.stats}));
      for(const item of can('trash.view')?value.trash||[]:[]){const entry=own(identity,'trash',item.id);let owner={sources:'sources',folder:'directory',records:'materials',simulation:'simulation'}[entry.type];if(entry.type==='combination')owner=comboMenu(identity,{id:JSON.parse(entry.payload).id},new URLSearchParams());item.ownerMenu=owner||null;}
    }
    if(path==='state')value=ok?stateFields(value,can):{error:typeof value.error==='string'?value.error:'请求未完成'};
    if(path==='combinations'){
      value.plans=value.plans.filter(p=>(p.workspace==='quick'?'quick':'combinations')===menu);
      const ids=new Set(value.plans.map(p=>p.id));value.results=value.results.filter(r=>ids.has(r.planId));
      if(!can('sources.view'))value.sources=[];if(!can('custom.view'))value.customMaterials=[];if(!can('reference.view'))value.profiles=[];
    }
    // No full webhook or credentials leave a tenant API, including nested
    // snapshots/config history. Services may retain secrets internally.
    const hide=object=>{if(!object||typeof object!=='object')return;for(const [key,item] of Object.entries(object)){if(/webhook|password_hash|token_hash/i.test(key)||key==='tenant_id'&&!identity.superadmin&&!identity.service)delete object[key];else hide(item);}};hide(value);
    return value;
  }
  return Object.freeze({
    own,setting,plan,permission,
    async protect(request,callback){
      const url=new URL(request.url),path=url.pathname.replace(/^\/api\//,''),method=request.method;
      let identity,body={};
      try{
        if(method!=='GET'){
          if(Number(request.headers.get('content-length')||0)>1500000)throw denied('输入内容过大',413);
          body=await request.clone().json();
          if(!body||typeof body!=='object'||Array.isArray(body))throw denied('请求格式无效',422);
          const origin=request.headers.get('origin');let expectedOrigin;try{expectedOrigin=new URL(config.TENANCY_PUBLIC_ORIGIN).origin;}catch{}
          if(origin&&origin!==expectedOrigin)throw denied('请求来源不匹配');
        }
        if(['auth/login','auth/bootstrap','auth/logout'].includes(path)){if(path!=='auth/logout')accounts.secure(request);return await callback();}
        const machine=['tick','service'].includes(path)&&config.COLLECTOR_SERVICE_TOKEN&&equal(request.headers.get('authorization')||'','Bearer '+config.COLLECTOR_SERVICE_TOKEN);
        if(machine&&method==='POST'&&path==='tick'&&body.scope==='plan'){if(body.tenantId||body.phase)throw denied('计划请求不能指定租户或阶段',422);const plan=ticks.plan();try{plan.maintenance=maintainPlatform(db);}catch{plan.maintenance={failed:true};}return Response.json(plan,{headers:{'Cache-Control':'no-store'}});}
        if(machine&&method==='POST'&&path==='tick'&&(body.scope==='all-tenants'||body.tenantId)){
          if(body.scope==='all-tenants'&&body.tenantId)throw denied('全租户巡检不能同时指定单租户',422);
          if(body.tenantId&&(typeof body.tenantId!=='string'||!body.tenantId))throw denied('租户无效',422);
          if(body.tenantId)serviceContext(db,body.tenantId);
          if(body.phase&&!['deadline','critical','normal'].includes(body.phase))throw denied('巡检阶段无效',422);
          if(body.phase&&!body.tenantId)throw denied('分阶段巡检必须指定租户',422);
          const args={tenantId:body.tenantId,run:callback,budgetMs:body.budgetMs??45000};
          const result=body.phase?await ticks.run({...args,phase:body.phase}):await ticks.runAll(args);if(body.scope==='all-tenants'){try{result.maintenance=maintainPlatform(db);}catch{result.maintenance={failed:true};result.failed++;}}
          return Response.json(result,{headers:{'Cache-Control':'no-store'}});
        }
        if(machine){const context=serviceContext(db,body.tenantId);identity={context,...contextIdentity(db,context)};}
        else{accounts.secure(request);identity=await accounts.identify(request.headers);}
        antiForgery(request,body,identity);
        const context=identity.context;
        if(PLATFORM_POLICY[method+' '+path]){validateContext(db,context,{platform:true});const data=await accounts.platformAction(context,path,method==='GET'?Object.fromEntries(url.searchParams):body);audit(db,identity.user.id,identity.tenantId,method==='GET'?'api-platform-read':'api-platform-write',path);
          if(path==='platform/records'&&url.searchParams.get('format')==='csv'){const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"',csv='\ufeff'+[data.columns,...data.rows.map(row=>data.columns.map(key=>row[key]))].map(row=>row.map(cell).join(',')).join('\r\n');return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="tenant-records.csv"','Cache-Control':'no-store'}});}
          return Response.json(data,{headers:{'Cache-Control':'no-store'}});}
        let policy=(method==='GET'?GET_POLICY:POST_POLICY)[path];if(!policy)throw denied('接口不存在',404);
        if(policy==='platform'){validateContext(db,context,{platform:true});if(path==='backup')throw denied('请使用后续阶段的加密备份入口；不再提供明文导出',501);audit(db,identity.user.id,identity.tenantId,method==='GET'?'api-platform-read':'api-platform-write',path);return await withIdentityRequest({db,context},callback);}
        if(policy==='self')return Response.json(await accounts.password(context,body),{headers:{'Cache-Control':'no-store'}});
        let input=body,refPath=path,query=url.searchParams;
        if(policy==='service'){
          if(!machine)validateContext(db,context,{platform:true});
          policy=path==='tick'?'settings.edit':OPERATION_POLICY[body.operation];if(!policy)throw denied('未知后台操作',404);
          input=body.value&&typeof body.value==='object'?body.value:body.operation==='previewSource'&&body.source&&typeof body.source==='object'?body.source:body;query=new URLSearchParams(body.query||{});
          refPath={configureSource:'source',crawlSource:'crawl',configureCombination:'combinations/save',combinationHistory:'combinations',recalculateCombination:'combinations/recalculate',configureSimulation:'simulations/save',refreshSimulation:'simulations/recalculate',configureCustomMaterial:'custom-materials/save',configureSourceAlert:'source-alerts/save',readStatus:'state',customMaterials:'custom-materials',simulations:'simulations',sourceAlerts:'source-alerts'}[body.operation]||path;
          if(body.id&&input.id&&body.id!==input.id)throw denied('对象标识不一致');
          if(body.id&&!input.id)input={...input,id:body.id};
        }
        const point=this.permission(policy,identity,input,query);
        if(point==='platform'){validateContext(db,context,{platform:true});return await callback();}
        const write=method!=='GET'&&!/\.(view|export)$/.test(point);
        validateContext(db,context,{permission:point,write});
        references(identity,refPath,input,query);additional(context,identity,refPath,input,query);
        if(path==='service'&&input.enabled&&['configureDrawSchedule','configureCustomMaterialSchedule'].includes(body.operation))validateContext(db,context,{permission:body.operation==='configureDrawSchedule'?'draws.run':'custom.run',write:true});
        if(path==='settings'&&input.key==='collectionSchedule'&&input.value?.interval!==undefined&&Number(input.value.interval)<validateContext(db,context,{permission:point}).tenant.min_collection_interval)throw denied('采集间隔小于租户下限',422);
        if(refPath==='sources/schedule'&&input.schedule?.mode==='interval'&&Number(input.schedule.interval)<validateContext(db,context,{permission:point}).tenant.min_collection_interval)throw denied('采集间隔小于租户下限',422);
        const external=[];
        if(['source','preview','number-reference/preview','number-reference/save'].includes(refPath))for(const key of ['url','content_url','contentUrl'])if(input[key])external.push([input[key],'collector']);
        if(refPath==='settings'&&['drawSource','historySource'].includes(input.key))for(const key of ['url','frameUrl','socketUrl','historyUrl'])if(input.value?.[key])external.push([input.value[key],key==='socketUrl'?'draw-websocket':'draw-json']);
        if(path==='service'&&['configureDrawSource','syncHistory'].includes(body.operation))for(const key of ['url','frameUrl','socketUrl','historyUrl'])if(input[key])external.push([input[key],key==='socketUrl'?'draw-websocket':'draw-json']);
        if(path==='wecom/save'&&input.webhook)external.push([input.webhook,'webhook']);
        for(const [value,purpose] of external){let timeout;await Promise.race([publicTarget(value,{purpose}),new Promise((_,fail)=>{timeout=setTimeout(()=>fail(denied('地址解析超时',422)),3000);})]).finally(()=>clearTimeout(timeout));}
        if(refPath==='source'&&input.interval!==undefined&&Number(input.interval)<validateContext(db,context,{permission:point}).tenant.min_collection_interval)throw denied('采集间隔小于租户下限',422);
        if(identity.superadmin)audit(db,identity.user.id,identity.tenantId,method==='GET'?'api-read':'api-write',path);
        return await withTenantRequest(db,context,point,write,async()=>{
          const response=await callback();
          if(response.headers.get('content-type')?.includes('application/json')){
            const value=redact(await response.json(),identity,path,point.split('.')[0],response.ok);
            if(response.ok&&path==='state'&&query.get('format')==='csv'){
              const rows={sources:value.sources,materials:value.rows,draws:value.draws,ranking:value.ranking,logs:value.jobs}[point.split('.')[0]]||[];
              const columns=[...new Set(rows.flatMap(row=>Object.keys(row)))];
              const cell=value=>'"'+String(typeof value==='object'?JSON.stringify(value):value??'').replaceAll('"','""')+'"';
              const csv=[columns.map(cell).join(','),...rows.map(row=>columns.map(key=>cell(row[key])).join(','))].join('\r\n');
              return new Response('\ufeff'+csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','Content-Disposition':'attachment; filename="records.csv"'}});
            }
            return Response.json(value,{status:response.status,headers:response.headers});
          }
          return response;
        });
      }catch(error){
        if(identity&&!identity.service&&error.status===403)audit(db,identity.user.id,identity.tenantId,'api-access-denied',path,'denied');
        return Response.json({error:error.status?error.message:'请求处理失败'},{status:error.status||400,headers:{'Cache-Control':'no-store'}});
      }
    },
  });
}
