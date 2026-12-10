import {AsyncLocalStorage} from 'node:async_hooks';
const tickTasks=new AsyncLocalStorage();
export const tickYield=()=>Object.assign(Error('本租户本轮预算已用完，下一轮继续'),{code:'TICK_BUDGET_EXHAUSTED'});
export function tickPhase(){return tickTasks.getStore()?.phase||'full';}
export function tickShouldYield(){const task=tickTasks.getStore();return !!task&&(task.yielded||task.signal?.aborted||performance.now()>=task.deadline);}
export function tickCheckpoint(){if(tickShouldYield())throw tickYield();}
export async function withTickWork(phase,budgetMs,callback){
 const controller=phase==='normal'?new AbortController():null,deadline=controller?performance.now()+budgetMs:Infinity;
 const timer=controller?setTimeout(()=>controller.abort(tickYield()),budgetMs):null;timer?.unref?.();
 try{return await tickTasks.run({phase,deadline,signal:controller?.signal,yielded:false},callback);}finally{clearTimeout(timer);}
}
export async function tickNetwork(options,callback){
 const task=tickTasks.getStore();if(!task?.signal)return callback(options);tickCheckpoint();
 const remaining=Math.floor(task.deadline-performance.now());if(remaining<1)throw tickYield();
 const timeout=Math.min(options?.timeout||18000,remaining),signal=options?.signal?AbortSignal.any([task.signal,options.signal]):task.signal;
 try{const result=await callback({...options,timeout,signal});tickCheckpoint();return result;}
 catch(error){if(tickShouldYield()||timeout<(options?.timeout||18000)&&/超时|Timeout|Abort/i.test(error.message||'')){task.yielded=true;throw tickYield();}throw error;}
}
