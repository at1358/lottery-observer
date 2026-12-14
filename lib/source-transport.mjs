// Retry only transient transport/server failures. Certificate errors, unsafe URLs and rejected
// content remain failures; no TLS or source-identity checks are relaxed.
export function sourceHttpError(status){
 return Object.assign(Error(`来源网站返回 HTTP ${status}`),{code:'SOURCE_HTTP_ERROR',httpStatus:status});
}
export function sourceBodyLimit(url){
 try{if(/^\/upload\/script\/\d{1,6}\/[a-f0-9]{8,64}\.js$/i.test(new URL(url).pathname))return 3000000;}catch{}
 return 1200000;
}
export function sourceVerificationError(html){
 if(/<title>\s*安全验证\s*<\/title>/i.test(html)&&/请拖动滑块|向右滑动完成验证/.test(html)||/\.cdn\/challenge\/verify/.test(html)&&/<title>\s*Security\s*<\/title>/i.test(html)||/<title>\s*请完成安全验证\s*<\/title>/i.test(html)&&/\/slider-captcha:static\/slider-captcha\.js/.test(html)&&/\bsliderCaptcha\s*\(/.test(html))return Object.assign(Error('入口要求浏览器安全验证，尚未返回资料正文；请先在浏览器完成验证并提供可访问的资料页地址'),{code:'ENTRY_HUMAN_VERIFICATION'});
 return null;
}
export function transientSourceError(error){
 if(!error||['UNSAFE_SOURCE_URL','UNRELATED_REDIRECT','ENTRY_HUMAN_VERIFICATION'].includes(error.code))return false;
 if(['TimeoutError','AbortError'].includes(error.name))return true;
 const code=error.cause?.code||error.code;
 if(code==='SOURCE_HTTP_ERROR')return [408,500,502,503,504].includes(error.httpStatus);
 if(code)return ['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'].includes(code);
 return /^(?:fetch failed|network error|socket hang up)$/i.test(error.message||'');
}
