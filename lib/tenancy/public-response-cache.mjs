// Anonymous HTTP bytes only. Never store parsed business results, identities,
// cookies, webhooks or POST responses. Each hit still passes current DNS policy.
export function publicResponseCache({ttlMs=15000,maxBytes=8_000_000,maxEntries=64}={}){
 const entries=new Map(),pending=new Map();let bytes=0;
 const clone=value=>({...value,headers:new Headers(value.headers),data:Buffer.from(value.data)});
 const remove=key=>{const old=entries.get(key);if(old)bytes-=old.data.length;entries.delete(key);};
 return Object.freeze({
  async load(key,loader){
   const at=Date.now();for(const [k,v] of entries)if(v.expiresAt<=at)remove(k);
   if(entries.has(key))return clone(entries.get(key));if(pending.has(key))return clone(await pending.get(key));
   if(pending.size>=maxEntries)return loader();
   const work=loader().then(value=>{
    if((value.status>=200&&value.status<400)&&value.data.length<=Math.min(1_200_000,maxBytes)&&!/private|no-store|no-cache|max-age\s*=\s*0(?:\D|$)/i.test(value.headers.get('cache-control')||'')){
     while(entries.size>=maxEntries||bytes+value.data.length>maxBytes)remove(entries.keys().next().value);
     const saved={...clone(value),headers:new Headers([...value.headers].filter(([name])=>['content-type','content-language','location','iv','cache-control','etag','last-modified'].includes(name))),expiresAt:Date.now()+ttlMs};entries.set(key,saved);bytes+=saved.data.length;
    }return value;
   });pending.set(key,work);try{return clone(await work);}finally{pending.delete(key);}
  },
  inspect(){return {entries:entries.size,pending:pending.size,bytes};},
 });
}
export function waitForPublicResponse(work,signal){
 if(!signal)return work;if(signal.aborted)return Promise.reject(new DOMException('外部请求已取消','AbortError'));
 return new Promise((resolve,reject)=>{const abort=()=>{signal.removeEventListener('abort',abort);reject(new DOMException('外部请求已取消','AbortError'));};signal.addEventListener('abort',abort,{once:true});work.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});});
}
