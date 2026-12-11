import {discoverEntry} from './entry-navigation.mjs';
import {resolveModule} from './content-resolver.mjs';
import {splitPeriods,parsePrediction,normalize} from './domain.mjs';
import {clientDocumentRoute} from './client-document.mjs';
const identityKey=value=>normalize(value||'').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase();
// A public document can change the domain printed after its author/title.
// Retain domain-only identities (e.g. 008111.com) and require a real author.
function publicIdentityKey(value){
 const text=normalize(value||''),withoutDomain=text.replace(/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?\/?/gi,''),author=withoutDomain.replace(/[【《〖\[][^】》〗\]]+[】》〗\]]/gu,'');
 return /[\p{Script=Han}]{2,}/u.test(author)?identityKey(withoutDomain):identityKey(text);
}
export async function resolveNavigationSource(source,options,downloadEntry,downloadDirect){
 try{return await discoverEntry(source.url,{...options,entryMode:source.entry_mode,keyword:source.entry_keyword||(source.entry_mode==='redirect'?(String(source.name||'').match(/【([^】]+)】/)?.[1]||source.name):''),line:source.entry_mode==='navigation'?source.entry_line:''},downloadEntry);}
 catch(entryError){
  const publicFallback=['ENTRY_HUMAN_VERIFICATION','ENTRY_NETWORK_FAILURE','ENTRY_REDIRECT_UNSUPPORTED'].includes(entryError.code)&&!!clientDocumentRoute(source.content_url);
  if((source.entry_mode!=='navigation'&&!publicFallback)||entryError.code==='UNSAFE_SOURCE_URL')throw entryError;
  const cached=source.content_url,identity=identityKey(options.identity);
  if(!cached||cached===source.url||!identity)throw entryError;
  try{
   const result=await resolveModule(await downloadDirect(cached),options,downloadDirect);
   if(identityKey(result.identity)!==identity&&!(publicFallback&&publicIdentityKey(result.identity)===publicIdentityKey(options.identity)))throw Error('备用正文不是已核验的同一栏目');
   if(!splitPeriods(result.text).some(row=>parsePrediction(row.raw,result.kind,source.name).valid))throw Error('备用正文尚无完整资料');
   return {...result,entryFallback:true,entryError:entryError.message,navigation:[{label:entryError.code==='ENTRY_HUMAN_VERIFICATION'?'入口要求浏览器安全验证':entryError.code==='ENTRY_NETWORK_FAILURE'?'入口网络暂不可用':entryError.code==='ENTRY_REDIRECT_UNSUPPORTED'?'已阻止入口的不受支持跳转':'固定入口暂不可用',url:source.url},{label:publicFallback?'使用上次核验的同栏目公开正文':'使用上次核验的同栏目正文',url:result.url}]};
  }catch(error){throw Error(entryError.message+'；上次正文也未通过核验：'+error.message);}
 }
}
