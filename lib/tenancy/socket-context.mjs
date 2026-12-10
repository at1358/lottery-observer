import {AsyncLocalStorage} from 'node:async_hooks';
import {Server as HttpServer} from 'node:http';
import {Server as HttpsServer} from 'node:https';
const key=Symbol.for('period-observer.socket-context');
const storage=globalThis[key]??=new AsyncLocalStorage();
const installed=Symbol.for('period-observer.socket-context-installed');
export function installSocketContext({guard}={}){
  for(const Server of [HttpServer,HttpsServer]){
    const original=Server.prototype.emit;if(original[installed])continue;
    const emit=function(event,...args){
      if(event!=='request')return original.call(this,event,...args);
      const request=args[0];
      if(guard?.(request,args[1]))return true;
      return storage.run({remoteAddress:request.socket.remoteAddress,tlsVerified:request.socket.encrypted===true},()=>original.call(this,event,...args));
    };
    Object.defineProperty(emit,installed,{value:true});Server.prototype.emit=emit;
  }
}
export function socketContext(){return storage.getStore()||{remoteAddress:null,tlsVerified:false};}
