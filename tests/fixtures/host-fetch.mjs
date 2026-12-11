// Node's fetch drops a supplied Host. Use a real HTTP request to model nginx's
// fixed Host on loopback integration ports, including deliberate forged values.
import http from 'node:http';
export async function hostFetch(input,options={}){
 const headers=new Headers(options.headers);if(!headers.has('host'))return globalThis.fetch(input,options);
 const url=new URL(input);if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('LOCAL_HTTP_FIXTURE_ONLY');
 const result=await new Promise((resolve,reject)=>{const req=http.request(url,{method:options.method||'GET',headers:Object.fromEntries(headers),signal:options.signal},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('error',reject);res.on('end',()=>{const h=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)h.append(res.rawHeaders[i],res.rawHeaders[i+1]);resolve(new Response([204,205,304].includes(res.statusCode)?null:Buffer.concat(chunks),{status:res.statusCode,headers:h}));});});req.on('error',reject);req.end(options.body);});
 if(options.redirect!=='manual'&&[301,302,303,307,308].includes(result.status)&&result.headers.has('location')){const next=new URL(result.headers.get('location'),url);if(next.origin!==url.origin)throw Error('LOCAL_REDIRECT_ONLY');const method=result.status===303||[301,302].includes(result.status)&&options.method==='POST'?'GET':options.method;return hostFetch(next,{...options,method,body:method==='GET'?undefined:options.body});}
 return result;
}
