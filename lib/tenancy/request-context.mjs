import {AsyncLocalStorage} from 'node:async_hooks';
import {validateContext,denied} from './context.mjs';
import {compileTenantSql} from './scoped-sql.mjs';

const requests=new AsyncLocalStorage();
const identities=new AsyncLocalStorage();
export function withIdentityRequest(state,callback){return identities.run(state,callback);}
export function currentIdentityRequest(){const state=identities.getStore()||requests.getStore();if(!state)throw denied();return state;}
export function withTenantRequest(db,context,permission,writeAllowed,callback){
  validateContext(db,context,{permission,write:writeAllowed});
  return requests.run(Object.freeze({db,context,permission,writeAllowed}),callback);
}
export function currentTenantRequest(){const state=requests.getStore();if(!state)throw denied();return state;}
export function prepareTenantStatement(db,sql,args){
  const state=currentTenantRequest();if(state.db!==db)throw denied();
  const write=!/^\s*SELECT\b/i.test(sql);
  if(write&&!state.writeAllowed)throw denied('读取请求不能修改业务数据');
  const access=validateContext(db,state.context,{permission:state.permission,write});
  return {...compileTenantSql(sql,args,access.tenantId),access};
}
