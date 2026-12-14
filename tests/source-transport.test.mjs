import test from 'node:test';import assert from 'node:assert/strict';
import {transientSourceError,sourceHttpError,sourceBodyLimit,sourceVerificationError} from '../lib/source-transport.mjs';

test('only recognized public encoded document paths receive the bounded 3 MB transport allowance',()=>{
 assert.equal(sourceBodyLimit('https://cdn.example/upload/script/11/d3cfe58782527430.js'),3000000);
 for(const url of ['https://cdn.example/large.html','https://cdn.example/script.js','https://cdn.example/upload/script/11/anything.js','https://cdn.example/upload/script/11/d3cfe58782527430.js/other','invalid'])assert.equal(sourceBodyLimit(url),1200000);
});
test('temporary DNS/socket failures and DOM timeouts are retryable, certificate and identity failures are not',()=>{
 for(const code of ['ENOTFOUND','EAI_AGAIN','ECONNRESET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET'])assert.equal(transientSourceError(Object.assign(Error('fetch failed'),{cause:{code}})),true);
 assert.equal(transientSourceError(new DOMException('operation timed out','TimeoutError')),true);assert.equal(transientSourceError(new DOMException('operation aborted','AbortError')),true);
 for(const error of [Object.assign(Error('fetch failed'),{cause:{code:'CERT_HAS_EXPIRED'}}),Object.assign(Error('fetch failed'),{cause:{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}}),Object.assign(Error('fetch failed'),{code:'UNSAFE_SOURCE_URL'}),Object.assign(Error('fetch failed'),{code:'UNRELATED_REDIRECT'}),Error('栏目身份不一致'),Error('没有完整资料')])assert.equal(transientSourceError(error),false);
});
test('temporary HTTP errors carry source status without changing our API status or retrying access denials',()=>{
 for(const status of [408,500,502,503,504]){const e=sourceHttpError(status);assert.equal(e.httpStatus,status);assert.equal(e.status,undefined);assert.equal(transientSourceError(e),true);assert.match(e.message,new RegExp('HTTP '+status));}
 for(const status of [400,401,403,404,410,429,501,505])assert.equal(transientSourceError(sourceHttpError(status)),false);
 assert.equal(transientSourceError(Object.assign(sourceHttpError(503),{cause:{code:'CERT_HAS_EXPIRED'}})),false);
});

test('verification HTML is identified before a public widget is treated as malformed data',()=>{
 for(const html of ['<title>安全验证</title>请拖动滑块','<title>Security</title><script src="/.cdn/challenge/verify"></script>']){
  const error=sourceVerificationError(html);assert.equal(error.code,'ENTRY_HUMAN_VERIFICATION');assert.equal(transientSourceError(error),false);
 }
 for(const html of ['<h2>安全验证说明</h2><p>340期资料【01 02】</p>','<title>Security</title>ordinary article','ab00ef1223'])assert.equal(sourceVerificationError(html),null);
});

test('slider-captcha template is a nonretryable verification page, not a broken column',()=>{
 const html='<title>请完成安全验证</title><script src="/slider-captcha:static/slider-captcha.js"></script><div id="captcha"></div><script>sliderCaptcha({id:"captcha"})</script>';
 const error=sourceVerificationError(html);assert.equal(error.code,'ENTRY_HUMAN_VERIFICATION');assert.equal(transientSourceError(error),false);
 for(const text of [html.replace('slider-captcha:static/slider-captcha.js','ordinary.js'),'<title>请完成安全验证</title><p>349期:资料说明</p>','<h2>安全验证教程</h2><script>sliderCaptcha({})</script>'])assert.equal(sourceVerificationError(text),null);
});
