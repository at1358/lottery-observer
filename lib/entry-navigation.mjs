import {load} from 'cheerio/slim';
import {staticDocumentWrites,resolveModule,materializeDocumentWrites,publishedDocumentScripts,decodeLiteral} from './content-resolver.mjs';
import {extractModule} from './extract.mjs';
import {encryptedShell,decryptShellPayload,encryptedScriptResource} from './encrypted-shell.mjs';
import {publicEntryTransports} from './entry-transports.mjs';
import {splitPeriods,parsePrediction} from './domain.mjs';
import {transientSourceError,sourceVerificationError} from './source-transport.mjs';
import {explicitAuthorColumn} from './column-identity.mjs';
const normalize=v=>String(v||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');
// Menus may print the author after the bracketed column name. Match these
// components independently, but require all of them before resolving ambiguity.
function exactColumn(label,name){
 const text=explicitAuthorColumn(name).normalize('NFKC'),column=text.match(/[【《〖\[]([^】》〗\]]+)[】》〗\]]/);
 if(!column)return false;
 const author=normalize(text.replace(column[0],'').replace(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?\/?/gi,''));
 const normalizedLabel=normalize(explicitAuthorColumn(label));
 return (!author||normalizedLabel.includes(author))&&normalizedLabel.includes(normalize(column[1]));
}
const decode=v=>{try{return new TextDecoder().decode(Uint8Array.from(atob(v),c=>c.charCodeAt(0)));}catch{return '';}};
const literal=String.raw`("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')`;
// Decode only the published data formats. Never evaluate remote JavaScript.
export function navigationLinks(html,base,keyword,line='',at=Date.now(),followLines=true,frameId=''){
 const $=load(html),found=[];const origin=new URL(base).origin;
 const add=(href,label,priority=4,type='page')=>{try{const u=new URL(href,base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return;found.push({url:u.href,label,priority,type,referer:base});}catch{}};
 const match=v=>normalize(v).includes(normalize(keyword))||exactColumn(v,keyword);
 $('a[href]').each((_,el)=>{const label=$(el).text().trim(),href=$(el).attr('href');if(match(label))add(href,label,0,'column');else if(followLines&&/线路|入口|进入网站|访问网站/.test(label)&&(!line||normalize(label).includes(normalize(line))))add(href,label,2);});
 const scripts=$('script').map((_,el)=>$(el).text()).get().join('\n');
 // A published frame loader derives a same-site HTML path from the one visible
 // holder's literal ID. The ID is carried only from its own parent document.
 if(/^[a-z][\w-]{0,39}$/i.test(frameId)&&/path\s*=\s*name\.endsWith\(["']\.html["']\)\s*\?\s*name\s*:\s*name\s*\+\s*["']\.html["']/.test(scripts)&&/loadIframe\(iframeId,\s*path\)/.test(scripts)&&/el\.src\s*=\s*url/.test(scripts)&&/if\s*\(el\)\s*init\(el\.id\)/.test(scripts))add(frameId.endsWith('.html')?frameId:frameId+'.html','入口公布的正文框架',1);
 found.push(...publicEntryTransports(html,base,at));
 for(const resource of publishedDocumentScripts(html,base))add(resource.url,'入口公开的编码正文脚本',1,'script');
 const scriptResource=encryptedScriptResource(html,base);if(scriptResource)add(scriptResource.url,'入口公开的加密脚本',1,'script');
 // The bounded hash router publishes both its allowed page keys and iframe
 // template. Preserve #dh on entry links so that this route can be resolved.
 const allowed=scripts.match(/\bvalidPages\s*=\s*(\[[^\]]+\])\s*;/),frame=scripts.match(/\.src\s*=\s*`(\/[a-zA-Z0-9_/-]+\/)\$\{(pageKey|matchedBase)\}\.html\$\{\s*suffix\s*\?\s*["']#["']\s*\+\s*encodeURIComponent\(suffix\)\s*:\s*["']["']\s*\}`/);
 const exactRouter=/validPages\.includes\(pageKey\)/.test(scripts),prefixRouter=/\bmatchedBase\s*=\s*validPages\.find\(\s*(\w+)\s*=>\s*pageKey\.startsWith\(\1\)\s*\)/.test(scripts);
 if(allowed&&frame&&/location\.hash\.slice\(1\)/.test(scripts)&&(frame[2]==='pageKey'?exactRouter:prefixRouter)){
  const keys=[...allowed[1].matchAll(/["']([a-z]+)["']/g)].map(m=>m[1]),match=new URL(base).hash.slice(1).match(/^([a-z][a-z0-9]*)(?:[-_.]([a-z0-9.]+))?$/i);
  const page=match&&(frame[2]==='matchedBase'?keys.find(key=>match[1].toLowerCase().startsWith(key)):keys.find(key=>match[1].toLowerCase()===key));
  if(page)add(frame[1]+page+'.html'+(match[2]?'#'+encodeURIComponent(match[2]):''),'入口标签对应的正文',1);
 }
 for(const m of scripts.matchAll(/JSON\s*\.\s*parse\s*\(\s*atob\s*\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)\s*\)/g)){
  try{const data=JSON.parse(decode(m[1]));for(const item of followLines&&Array.isArray(data.quick)?data.quick:[]){if(item.url&&(!line||normalize(item.title).includes(normalize(line))))add(item.url,item.title||'线路入口',2);}}catch{}
 }
 // This public dispatcher constructs a daily script URL from month/day and the
 // encoded entry address. Recognize that exact format instead of running it.
 if(/getMonth\(\)\s*\+\s*1/.test(scripts)&&/api\.2\.JS\?1,/.test(scripts)&&/btoa\(l\)/.test(scripts)){
  const date=new Date(at+8*3600000),md=String(date.getUTCMonth()+1)+date.getUTCDate(),address=base.replace(/^https?:\/\//,'');
  for(const m of scripts.matchAll(/atob\(['"]([A-Za-z0-9+/=]+)['"]\)/g)){const suffix=decode(m[1]);if(/^\.[a-z0-9.-]+$/.test(suffix))add('https://gn'+md+suffix+'/api.2.JS?1,'+btoa(address),'入口线路分配',1,'dispatcher');}
 }
 const assigned=scripts.match(/(?:var|let|const)\s+bajm2\s*=\s*atob\(['"]([A-Za-z0-9+/=]+)['"]\)/);
 if(assigned&&decode(scripts.match(/bajm1\s*=\s*atob\(['"]([^'"]+)/)?.[1]||'')==='window.location.href='){
  const target=decode(assigned[1]),random=crypto.randomUUID().replace(/-/g,'').slice(0,5);
  if(/SjFanMiao/.test(scripts)&&target.includes('+SjFanMiao+'))add(target.replace(/\+SjFanMiao\+/g,random).replace(/\|/g,'.'),'入口公布的当前线路',1);
  else if(!target.includes('+SjFanMiao+')&&/\bbajm2\s*=\s*bajm2\.replace\(\s*\/\\\|\/g\s*,\s*['"]\.['"]\s*\)/.test(scripts))add(target.replace(/\|/g,'.'),'入口公布的固定目标',1);
 }
 for(const m of scripts.matchAll(new RegExp(String.raw`(?:window\.)?location\s*(?:\.\s*href)?\s*=\s*${literal}`,'g')))add(decodeLiteral(m[1]),'入口跳转',3);
 for(const m of scripts.matchAll(new RegExp(String.raw`(?:window\.)?location\s*\.\s*(?:replace|assign)\s*\(\s*${literal}\s*\)`,'g')))add(decodeLiteral(m[1]),'入口跳转',3);
 $('meta[http-equiv]').each((_,el)=>{if($(el).attr('http-equiv')?.toLowerCase()==='refresh'){const url=$(el).attr('content')?.match(/url\s*=\s*['"]?([^'"\s]+)/i)?.[1];if(url)add(url,'入口跳转',3);}});
 $('iframe[src],frame[src],script[src]').each((_,el)=>{try{const url=new URL($(el).attr('src'),base);if(url.origin!==origin)return;const script=el.name==='script';if(script&&!/(?:\/am(?:[-.]|tiezi)|\/index\.|\/nav\.|\/menu\.|\/entry\.|\/(?:redirect|jump)\.|\/bbs|\/payload|^\/zy\/zy\.js$|^\/ldcd\d{1,2}\.js$|^\/(?:cjjgf|cjlbx)\/gsb\d{2}\.js$)/i.test(url.pathname))return;if(/(?:\/xg\.|\/hk\.|\/kuaile\.)/i.test(url.pathname))return;add(url.href,script?'站内栏目脚本':'站内正文',4,script?'script':'page');if(script&&/^\/ldcd\d{1,2}\.js$/i.test(url.pathname)&&$('.i_con[id]').length===1){const id=$('.i_con[id]').attr('id');if(/^[a-z][\w-]{0,39}$/i.test(id))found.at(-1).frameId=id;}}catch{}});
 const seen=new Set();return found.sort((a,b)=>a.priority-b.priority).filter(r=>{if(seen.has(r.url))return false;seen.add(r.url);return true;});
}
export async function discoverEntry(entry,options,download,{maxRequests=28,timeoutMs=90000}={}){
 const redirectMode=options.entryMode==='redirect',keyword=String(options.keyword||(redirectMode?options.name:'')||'').trim();if(!normalize(keyword))throw Error('请填写入口查找的栏目关键词');
 const queue=[{url:entry,type:'page',label:'固定入口',depth:0}],visited=new Set(),started=Date.now();let requests=0,lastError,blockedLine,rediscovered=false;
 while(queue.length&&requests<maxRequests&&Date.now()-started<timeoutMs){
  const item=queue.shift();if(visited.has(item.url)||item.depth>12)continue;visited.add(item.url);requests++;
  try{
   const data=await download(item.url,item.referer,item.request);const trail=[...(item.trail||[]),{label:item.label,url:data.url}];
   if(data.redirectUrl){queue.unshift({url:data.redirectUrl,referer:data.url,request:data.redirectRequest,label:'入口公布的跳转',depth:item.depth+1,trail});continue;}
   let html=item.encrypted?decryptShellPayload(data.text,item.encrypted.key):item.type==='script'?staticDocumentWrites(data.text)+'\n<script>'+data.text+'</script>':materializeDocumentWrites(data.text);
   const verification=sourceVerificationError(html);if(verification)throw verification;
   // Dispatcher responses are script data, parsed by navigationLinks below.
   if(item.type==='dispatcher')html='<script>'+data.text+'</script>';
   const base=item.encrypted?.shellUrl||item.documentUrl||data.url;
   if(item.type==='column'){
    const result=await resolveModule({...data,text:html,url:base},options,(url)=>download(url,base));return {...result,navigation:trail,visited:requests+result.visited};
   }
   if(/\d{1,3}\s*期/.test(html)||html.includes('&#')&&/\d{1,3}\s*期/.test(load(html).text())){
    try{const result=extractModule(html,options);if(!splitPeriods(result.text).some(row=>parsePrediction(row.raw,result.kind,options.name).valid))throw Error('当前页面仅有栏目链接或未完整公布的资料，继续查找正文');return {...result,html,url:base,navigation:trail,visited:requests};}catch(e){lastError=e;}
   }
   const encrypted=encryptedShell(html,base);if(encrypted){queue.unshift({url:encrypted.dataUrl,encrypted,label:'站内栏目列表',depth:item.depth+1,trail});continue;}
   const links=navigationLinks(html,base,keyword,options.line,Date.now(),!redirectMode,item.frameId);
   const exact=links.filter(l=>l.type==='column'&&exactColumn(l.label,options.name));
   const columns=exact.length?exact:links.filter(l=>l.type==='column'),topicPath=/^\/topic\/\d+\.html$/.test(options.contentPath||'')?options.contentPath:null;
   // A verified topic ID survives daily hostname and headline-period changes.
   // It is followed only when the current site's own menu still publishes it.
   const topicLinks=topicPath?columns.filter(link=>/^\/topic\/\d+\.html$/.test(new URL(link.url).pathname)):[],preferred=topicLinks.filter(link=>new URL(link.url).pathname===topicPath);
   if(!topicLinks.length&&new Set(columns.map(l=>l.url)).size>1)throw Error('入口中有多个同名栏目，请使用完整作者及栏目关键词');
   const chosen=topicLinks.length?links.filter(link=>link.type!=='column'||preferred.includes(link)):exact.length?links.filter(l=>l.type!=='column'||exact.includes(l)):links;
   queue.unshift(...chosen.map(link=>({...link,depth:item.depth+1,trail,documentUrl:link.type==='script'?base:undefined})));
  }catch(e){if(e.code==='UNSAFE_SOURCE_URL'||/多个同名栏目/.test(e.message))throw e;lastError=e;
   // A verification page blocks that line only. Other lines already published
   // by the entry can still be checked, without interacting with the challenge.
   if(['ENTRY_HUMAN_VERIFICATION','ENTRY_REDIRECT_UNSUPPORTED'].includes(e.code)){blockedLine=e;continue;}
   // A temporary connection failure must not permanently lose the only entry
   // page. Retry once within the same request/time budget; never change TLS.
   if(!item.retry&&transientSourceError(e)){visited.delete(item.url);queue.unshift({...item,retry:true});}
   // A dispatcher may assign an expired temporary hostname. After its one
   // transport retry, re-read the public entrance once to obtain a fresh line.
   // Keep the original request/time limits; never retry challenges or unsafe URLs.
   if(!queue.length&&item.depth>0&&item.retry&&!rediscovered&&!blockedLine&&transientSourceError(e)){
    rediscovered=true;visited.clear();queue.push({url:entry,type:'page',label:'重新识别入口公布的线路',depth:0});
   }
  }
 }
 if(blockedLine)throw blockedLine;
 const error=Error((redirectMode?'入口跳转后未找到':'固定入口未找到')+'「'+keyword+'」的有效正文（已检查 '+requests+' 个页面）：'+(lastError?.message||'入口未公布可识别的跳转或栏目链接'));
 if(transientSourceError(lastError))error.code='ENTRY_NETWORK_FAILURE';throw error;
}
