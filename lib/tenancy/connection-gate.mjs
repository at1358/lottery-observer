// Space actual public connections, including non-cacheable responses. Live
// WebSockets retain their own feed and DNS pin instead of sharing a connection.
export function publicConnectionGate({gapMs=250,maxKeys=128,clock=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const starts=new Map();
 return async(url,deadline)=>{
  const key=createHash('sha256').update(url).digest('hex');
  const now=clock();for(const [stored,at] of starts)if(at+gapMs<=now)starts.delete(stored);
  if(!starts.has(key)&&starts.size>=maxKeys)throw Error('外部连接繁忙，请稍后重试');
  const target=Math.max(now,(starts.get(key)||0)+gapMs);if(target>=deadline)throw Error('外部连接限频，请稍后重试');starts.set(key,target);
  if(target>now)await wait(target-now);
 };
}
import {createHash} from 'node:crypto';
