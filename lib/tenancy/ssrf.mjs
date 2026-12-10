import {isIP} from 'node:net';
import {lookup as dnsLookup} from 'node:dns/promises';
import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {gunzipSync,inflateSync,brotliDecompressSync} from 'node:zlib';
import {waitForPublicResponse} from './public-response-cache.mjs';
import {createHash} from 'node:crypto';

const reject=(droppedAddresses=[])=>{throw Object.assign(new Error('外部地址未通过安全校验'),{status:422,code:'SSRF_BLOCKED',droppedAddresses});};
// Deployment policy: discard 2001::/32 DNS pollution, never use it to connect.
// Match both compressed and expanded second words, without widening to /23.
const poisonedAddress=address=>isIP(address)===6&&/^2001:(?:0{1,4}:|:)/i.test(address);
const tooLarge=()=>Object.assign(Error('外部响应过大'),{code:'RESPONSE_TOO_LARGE'});
export function publicAddress(address){
  if(isIP(address)===4){
    const p=address.split('.').map(Number),[a,b,c]=p;
    // IETF assignments and TEST-NET-1 are 192.0.0.0/24 and 192.0.2.0/24.
    return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99))||(a===198&&(b===18||b===19||b===51&&c===100))||(a===203&&b===0&&c===113));
  }
  if(isIP(address)!==6)return false;
  const canonical=new URL('http://['+address+']/').hostname.slice(1,-1),parts=canonical.split('::'),left=parts[0]?parts[0].split(':'):[],right=parts[1]?parts[1].split(':'):[];
  const words=parts.length===1?left:[...left,...Array(8-left.length-right.length).fill('0'),...right];
  const n=words.map(v=>parseInt(v,16));
  // Public global unicast only; exclude special-use, documentation, transition
  // and mapped addresses (including NAT64). Conservatively deny new allocations.
  // The 3fff::/20 documentation prefix covers second words 0000–0fff only.
  return n.length===8&&n[0]>=0x2000&&n[0]<0x4000&&!(n[0]===0x2001&&(n[1]<=0x1ff||n[1]===0xdb8))&&n[0]!==0x2002&&!(n[0]===0x3fff&&n[1]<=0xfff);
}
export async function publicTarget(input,{purpose='collector',lookup=dnsLookup}={}){
  let url;try{url=new URL(input);}catch{reject();}
  const protocols=purpose==='draw-websocket'?['ws:','wss:']:['http:','https:'];
  if(!['collector','draw-json','draw-websocket','webhook'].includes(purpose)||!protocols.includes(url.protocol)||url.username||url.password||url.href.length>4096)reject();
  const host=url.hostname.toLowerCase();
  if(isIP(host.replace(/^\[|\]$/g,''))||!host.includes('.')||host.endsWith('.')||/(^|\.)(localhost|local|internal|test|invalid|onion|home|lan)$/.test(host)||!/^[a-z0-9.-]+$/.test(host))reject();
  if(purpose==='webhook'&&(url.protocol!=='https:'||host!=='qyapi.weixin.qq.com'||url.port||url.pathname!=='/cgi-bin/webhook/send'||!url.searchParams.get('key')||[...url.searchParams.keys()].some(k=>k!=='key')))reject();
  const resolved=await lookup(host,{all:true,verbatim:true});
  const droppedAddresses=[...new Set(resolved.filter(r=>poisonedAddress(r.address)).map(r=>r.address))];
  const addresses=resolved.filter(r=>!poisonedAddress(r.address));
  if(!addresses.length||addresses.some(r=>!publicAddress(r.address)))reject(droppedAddresses);
  const candidates=addresses.map(r=>({address:r.address,family:isIP(r.address)}));
  if(['collector','draw-json','draw-websocket'].includes(purpose))candidates.sort((a,b)=>a.family-b.family);
  return {url,addresses:candidates,droppedAddresses};
}
export function pinnedLookup(addresses,hostname){
  return (_host,options,callback)=>{
    if(typeof options==='function'){callback=options;options={};}
    if(hostname&&_host.toLowerCase()!==hostname.toLowerCase())return callback(Error('连接域名与已验证目标不一致'));
    const wanted=addresses.filter(a=>!options?.family||a.family===options.family);
    if(!wanted.length)return callback(Error('没有适用的公网地址'));
    if(options?.all)return callback(null,wanted);
    callback(null,wanted[0].address,wanted[0].family);
  };
}
// DNS is validated AND pinned to the connection, including every redirect. TLS
// keeps the original hostname/SNI and normal certificate verification.
export function safeFetcher({lookup=dnsLookup,connect,responseCache,connectionGate}={}){
  return async function fetchPublic(input,{purpose='collector',method='GET',headers={},body,signal,maxBytes=3_000_000,timeout=20000,redirect='follow',sharePublic=false}={}){
    if(!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>10_000_000||!Number.isInteger(timeout)||timeout<1||timeout>60000)reject();
    const methods=purpose==='webhook'?['POST']:purpose==='collector'?['GET','POST']:['GET'];
    if(!methods.includes(method)||!['manual','follow','error'].includes(redirect)||body!==undefined&&(typeof body!=='string'||Buffer.byteLength(body)>1_500_000))reject();
    let current=input;
    const deadline=Date.now()+timeout;
    for(let hop=0;hop<=5;hop++){
      let resolutionTimer;
      const target=await Promise.race([publicTarget(current,{purpose,lookup}),new Promise((_,fail)=>{resolutionTimer=setTimeout(()=>fail(Error('域名解析超时')),Math.max(1,deadline-Date.now()));})]).finally(()=>clearTimeout(resolutionTimer));
      const remaining=deadline-Date.now();if(remaining<=0)throw Error('外部请求超时');
      let request,requestTimer;
      const outgoing=new Headers(headers);outgoing.delete('host');outgoing.delete('authorization');outgoing.delete('cookie');outgoing.set('accept-encoding','identity');
      const credentialed=[...target.url.searchParams.keys()].some(key=>/^(key|token|secret|signature|accesstoken|apikey|auth|authtoken|authkey|authorization|password|pwd|session|sessionid|jwt)$/.test(key.toLowerCase().replace(/[-_]/g,'')))||[...outgoing.keys()].some(key=>/^(proxy-authorization|x-api-key|x-auth-token)$/i.test(key));
      const shared=sharePublic&&responseCache&&method==='GET'&&body===undefined&&purpose!=='webhook'&&!credentialed;
      const load=async()=>{
       if(sharePublic&&purpose!=='webhook'&&connectionGate)await connectionGate(target.url.href,deadline);
       const remaining=deadline-Date.now();if(remaining<=0)throw Error('外部请求超时');
       return new Promise((resolve,rejectPromise)=>{
        const transport=connect||(target.url.protocol==='https:'?httpsRequest:httpRequest);
        request=transport(target.url,{method,headers:Object.fromEntries(outgoing),agent:false,lookup:pinnedLookup(target.addresses,target.url.hostname),servername:target.url.hostname,rejectUnauthorized:true,signal:shared?undefined:signal,timeout:remaining},incoming=>{
          const chunks=[];let length=0;
          incoming.on('error',rejectPromise);
          incoming.on('data',chunk=>{length+=chunk.length;if(length>maxBytes){incoming.destroy();request.destroy();rejectPromise(tooLarge());}else chunks.push(chunk);});
          incoming.on('end',()=>{
            try{
              let data=Buffer.concat(chunks);const encoding=incoming.headers['content-encoding'];
              if(encoding){const decompress={gzip:gunzipSync,deflate:inflateSync,br:brotliDecompressSync}[encoding];if(!decompress)throw Error('不支持的内容压缩');data=decompress(data,{maxOutputLength:maxBytes});}
              const resultHeaders=new Headers();for(const [key,value] of Object.entries(incoming.headers))if(value!==undefined&&!['content-encoding','content-length','set-cookie'].includes(key))resultHeaders.set(key,Array.isArray(value)?value.join(', '):value);
              resolve({status:incoming.statusCode,headers:resultHeaders,data});
            }catch(e){rejectPromise(e.code==='ERR_BUFFER_TOO_LARGE'?tooLarge():e);}
          });
        });
        requestTimer=setTimeout(()=>{request.destroy();rejectPromise(Error('外部请求超时'));},remaining);
        request.on('timeout',()=>{request.destroy();rejectPromise(Error('外部请求超时'));});request.on('error',rejectPromise);request.end(body);
      }).finally(()=>clearTimeout(requestTimer));};
      const key=createHash('sha256').update(JSON.stringify([purpose,target.url.href,[...outgoing],maxBytes,timeout])).digest('hex');
      const response=await (shared?waitForPublicResponse(responseCache.load(key,load),signal):load());
      if([301,302,303,307,308].includes(response.status)){
        if(purpose==='webhook'||redirect==='error'||!response.headers.get('location')||hop===5)reject();
        if(redirect==='manual')return new Response(response.data,{status:response.status,headers:response.headers});
        current=new URL(response.headers.get('location'),target.url).href;continue;
      }
      return new Response([204,205,304].includes(response.status)?null:response.data,{status:response.status,headers:response.headers});
    }
    reject();
  };
}
