import {denied} from './context.mjs';
// Only the explicitly configured local reverse proxy may assert HTTPS. The
// deployment must strip client-supplied forwarding headers at that boundary.
export function requireTenantHttps(request,{publicOrigin,trustedProxy=false,remoteAddress,tlsVerified}={}){
  let origin;try{origin=new URL(publicOrigin);}catch{throw denied('租户登录尚未开放：请先配置HTTPS',503);}
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw denied('租户登录尚未开放：请先配置HTTPS',503);
  if(request.headers.has('host')&&request.headers.get('host')!==origin.host)throw denied('租户登录只允许配置的HTTPS主机',403);
  const incoming=new URL(request.url);
  if(tlsVerified===true&&incoming.protocol==='https:'&&incoming.origin===origin.origin)return;
  const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remoteAddress);
  if(trustedProxy&&loopback&&request.headers.get('x-forwarded-proto')==='https'&&request.headers.get('x-forwarded-host')===origin.host)return;
  throw denied('租户登录只允许HTTPS',403);
}
