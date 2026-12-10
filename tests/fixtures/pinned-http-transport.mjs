// Test preload only. Preserve existing HTTP fixtures while exercising the
// production DNS validation and pinned node:http(s) transport. Never live I/O.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns/promises';
import {syncBuiltinESMExports} from 'node:module';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
if(!process.env.QA_WECOM_LOG||!/^5\d{3}$/.test(process.env.PORT||''))throw Error('Local QA transport only');
const originalLookup=dns.lookup;
dns.lookup=async(host,options)=>{
 if(['localhost','127.0.0.1','::1'].includes(host))return originalLookup(host,options);
 return options?.all?[{address:'93.184.216.34',family:4}]:{address:'93.184.216.34',family:4};
};
for(const transportModule of [http,https]){
 const original=transportModule.request;
 transportModule.request=(input,options,callback)=>{
  const url=new URL(input);
  if(['localhost','127.0.0.1','::1'].includes(url.hostname))return original(input,options,callback);
  const request=new EventEmitter();let stopped=false;
  request.destroy=()=>{stopped=true;};
  request.end=body=>queueMicrotask(async()=>{
   try{
    options.lookup(url.hostname,{all:true},(error,addresses)=>{if(error)throw error;if(addresses.some(r=>r.address!=='93.184.216.34'))throw Error('Unexpected unpinned fixture address');});
    const headers={...options.headers};for(const name of ['Content-Type','Origin','Referer','User-Agent','Accept','Accept-Language','Cache-Control']){const value=headers[name.toLowerCase()];if(value!==undefined)headers[name]=value;}
    const response=await globalThis.fetch(url,{method:options.method,headers,body,redirect:'manual'});
    if(stopped)return;
    const incoming=Readable.from([Buffer.from(await response.arrayBuffer())]);incoming.statusCode=response.status;incoming.headers=Object.fromEntries(response.headers);callback(incoming);
   }catch(error){if(!stopped)request.emit('error',error);}
  });return request;
 };
}
syncBuiltinESMExports();
