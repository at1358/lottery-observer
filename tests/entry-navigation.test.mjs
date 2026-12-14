import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationLinks,discoverEntry} from '../lib/entry-navigation.mjs';
import {encryptedScriptResource} from '../lib/encrypted-shell.mjs';
const options={name:'无敌牛哥【绝杀一段】',kind:'杀段',keyword:'无敌牛哥',sample:'305期:绝杀一段【六段】开:？00准',selector:'auto',autoRelocate:true};
const content='<div class="column"><h2>无敌牛哥【绝杀一段】</h2><p>305期:绝杀一段【六段】开:？00准</p><p>306期:绝杀一段【四段】开:？00准</p></div>';
test('published fixed-entry JSON line list excludes unrelated portal links and respects chosen line',()=>{
 const data={quick:[{title:'线路入口①',url:'https://line1.example/'},{title:'线路入口②',url:'https://line2.example/'}]};
 const html='<a href="https://ads.example/">广告</a><script>var enter=JSON.parse(atob("'+Buffer.from(JSON.stringify(data),'utf8').toString('base64')+'"))</script>';
 assert.deepEqual(navigationLinks(html,'http://portal.example/','稳杀五码','入口②').map(l=>l.url),['https://line2.example/']);
});
test('daily public dispatcher is decoded as data without executing its eval',()=>{
 const html=`<script>function d(){return new Date().getMonth()+1}l=btoa(l);j.src="https://gn"+zzSub+atob("${btoa('.jumpcdn.net')}")+"/api.2.JS?1,"+l</script>`;
 assert.equal(navigationLinks(html,'http://3845.com/','稳杀五码','',Date.parse('2026-11-02T00:00:00Z'))[0].url,'https://gn112.jumpcdn.net/api.2.JS?1,Mzg0NS5jb20v');
 const assigned=`<script>var bajm1=atob('${btoa('window.location.href=')}');var bajm2=atob('${btoa('https://+SjFanMiao+|line|example:1348/')}');bajm2=bajm2.replace(/\+SjFanMiao\+/g,SjLet(5));eval('throw something');</script>`;
 assert.match(navigationLinks(assigned,'https://dispatcher.example/','稳杀五码')[0].url,/^https:\/\/[a-f0-9]{5}\.line\.example:1348\/$/);
});
test('entry follows selected line and a document.write navigation menu to exact column',async()=>{
 const pages={'http://entry.example/':'<a href="https://line.example/">线路入口①</a>','https://line.example/':'<script src="/wz/js/amtiezi-03.js"></script>','https://line.example/wz/js/amtiezi-03.js':`document.write('<a href="/bbs/069.html">306期：无敌牛哥【绝杀一段】</a>')`,'https://line.example/bbs/069.html':content};
 const calls=[];const result=await discoverEntry('http://entry.example/',options,async url=>{calls.push(url);assert.ok(url in pages);return {url,text:pages[url]};});
 assert.equal(result.url,'https://line.example/bbs/069.html');assert.match(result.text,/306期/);assert.equal(calls.length,4);
 assert.ok(result.navigation.some(s=>s.label.includes('无敌牛哥')));
});
test('ambiguous same-name columns stop without choosing either',async()=>{
 await assert.rejects(discoverEntry('http://entry.example/',options,async url=>({url,text:'<a href="/a">无敌牛哥</a><a href="/b">无敌牛哥</a>'})),/多个同名栏目/);
});
test('unrelated redirects cannot succeed without matching column; budget and URL validation remain enforced',async()=>{
 let count=0;await assert.rejects(discoverEntry('http://entry.example/',options,async url=>{count++;return {url,text:'广告首页'};},{maxRequests:2}),/未找到/);assert.equal(count,1);
 const links=navigationLinks('<a href="javascript:alert(1)">线路入口</a><a href="file:///etc/passwd">无敌牛哥</a>','http://entry.example/','无敌牛哥');assert.deepEqual(links,[]);
 await assert.rejects(discoverEntry('http://entry.example/',options,async url=>{if(url.includes('127.0.0.1'))throw Error('禁止内部地址');return {url,text:'<a href="http://127.0.0.1/admin">线路入口</a>'};}),/禁止内部地址/);
});
test('redirect mode follows a published cross-site destination and frames without selecting a line',async()=>{
 let host='first.example';const calls=[];
 const download=async url=>{calls.push(url);if(url==='http://entry.example/')return {url,text:'',redirectUrl:'https://'+host+'/_1491_.app#1491'};
  if(url.includes('_1491_'))return {url,text:'<a href="https://unrelated.example/">线路入口</a><iframe src="/wz/am.html"></iframe>'};
  assert.equal(url,'https://'+host+'/wz/am.html');return {url,text:content};};
 const redirect={...options,entryMode:'redirect',keyword:''};
 const first=await discoverEntry('http://entry.example/',redirect,download);assert.equal(first.url,'https://first.example/wz/am.html');
 host='second.example';const second=await discoverEntry('http://entry.example/',redirect,download);assert.equal(second.url,'https://second.example/wz/am.html');assert.match(second.text,/306期/);
 assert.ok(calls.every(url=>!url.includes('unrelated')));assert.equal(calls.filter(url=>url==='http://entry.example/').length,2);
});
test('literal script, external redirect script and meta-refresh jumps are parsed without running JavaScript',async()=>{
 const pages={'http://entry.example/':'<script src="/redirect.js"></script>','http://entry.example/redirect.js':'window.location.replace("https://target.example/start"); throw new Error("must never execute")','https://target.example/start':'<meta http-equiv="refresh" content="0; url=/article">','https://target.example/article':content};
 const result=await discoverEntry('http://entry.example/',{...options,entryMode:'redirect'},async url=>{assert.ok(url in pages);return {url,text:pages[url]};});assert.equal(result.url,'https://target.example/article');
 const links=navigationLinks('<script>location.assign("https://target.example/article")</script>','http://entry.example/','无敌牛哥');assert.equal(links[0].url,'https://target.example/article');
});
test('redirect loops and unmatched target pages do not become successful collections',async()=>{
 let calls=0;await assert.rejects(discoverEntry('http://entry.example/',{...options,entryMode:'redirect'},async url=>{calls++;return {url,text:'',redirectUrl:url.includes('entry')?'https://target.example/':'http://entry.example/'};}),/未找到/);assert.equal(calls,2);
 await assert.rejects(discoverEntry('http://entry.example/',{...options,entryMode:'redirect'},async url=>({url,text:'<div>没有资料的广告页面</div>'})),/未找到/);
});
const loader=`<script>(function(){const encrypted="U2FsdGVkX1/L7jbzSSGQEW0otyB4hDNaCA7KRChBoipATIS4xVjM3a2y8t5tjmkk";const key="oulocalKey";function decryptAES(cipher,key){const bytes=CryptoJS.AES.decrypt(cipher,key);return bytes.toString(CryptoJS.enc.Utf8);}const url=decryptAES(encrypted,key);const s=document.createElement("script");s.src=url;})();</script>`;
const router='const raw=location.hash.slice(1);const validPages=["dh","xg"];const pageKey=pageKeyRaw.toLowerCase();if(!validPages.includes(pageKey))return;iframe.src = `/seryuq/${pageKey}.html${suffix ? "#" + encodeURIComponent(suffix) : ""}`;';
test('7011 published encrypted loader and whitelisted hash frame are decoded without executing scripts',async()=>{
 assert.equal(encryptedScriptResource(loader,'https://site.example/#dh').url,'https://site.example/assets/main.js?v=7011');
 const pages={'https://site.example/#dh':loader,'https://site.example/assets/main.js?v=7011':router,'https://site.example/seryuq/dh.html':'<iframe src="/article.html"></iframe>','https://site.example/article.html':content};
 const result=await discoverEntry('https://site.example/#dh',options,async url=>{assert.ok(url in pages,url);return {url,text:pages[url]};});assert.equal(result.url,'https://site.example/article.html');
 assert.ok(result.navigation.some(item=>item.url.includes('/seryuq/dh.html')));
 assert.equal(navigationLinks('<a href="https://site.example/#dh">线路入口①</a>','http://entry.example/','无敌牛哥')[0].url,'https://site.example/#dh');
});
test('encrypted entry navigation rejects non-literal configuration and unannounced hash routes',()=>{
 assert.equal(encryptedScriptResource(loader.replace('const key="oulocalKey";','const key=executeRemoteCode();'),'https://site.example/#dh'),null);
 assert.deepEqual(navigationLinks('<script>'+router+'</script>','https://site.example/#admin','无敌牛哥'),[]);
 assert.deepEqual(navigationLinks('<script>'+router+'</script>','https://site.example/#dh-../../secret','无敌牛哥'),[]);
});
const prefixRouter='const raw=location.hash.slice(1);const validPages=["dh","zs","xg"];const pageKey=pageKeyRaw.toLowerCase();const matchedBase = validPages.find(v => pageKey.startsWith(v));if(!matchedBase)return;iframe.src = `/payloads/${matchedBase}.html${suffix ? "#" + encodeURIComponent(suffix) : ""}`;';
test('13349 prefix router resolves only its announced base path and preserves safe fragments',async()=>{
 assert.equal(navigationLinks('<script>'+prefixRouter+'</script>','https://site.example/#dh2026-new','特围㊱码')[0].url,'https://site.example/payloads/dh.html#new');
 const pages={'https://site.example/#dh':loader,'https://site.example/assets/main.js?v=7011':prefixRouter,'https://site.example/payloads/dh.html':'<iframe src="/article.html"></iframe>','https://site.example/article.html':content};
 const result=await discoverEntry('https://site.example/#dh',options,async url=>{assert.ok(url in pages,url);return {url,text:pages[url]};});assert.equal(result.url,'https://site.example/article.html');
 for(const hash of ['admin','dh/../../private','dh-../../secret'])assert.deepEqual(navigationLinks('<script>'+prefixRouter+'</script>','https://site.example/#'+hash,'特围㊱码'),[]);
});
test('a temporary entry fetch failure retries once without changing URL or exceeding the budget',async()=>{
 let calls=0;const result=await discoverEntry('https://site.example/article',options,async url=>{if(++calls===1)throw Error('fetch failed');return {url,text:content};});assert.equal(calls,2);assert.match(result.text,/305期/);
 calls=0;await assert.rejects(discoverEntry('https://site.example/',options,async()=>{calls++;throw Error('fetch failed');},{maxRequests:1}),/已检查 1 个页面/);assert.equal(calls,1);
});

test('a failed assigned temporary line is rediscovered once from the public entry',async()=>{
 let entrances=0;const calls=[];
 const result=await discoverEntry('https://entry.example/',options,async url=>{
  calls.push(url);
  if(url==='https://entry.example/')return {url,text:'<a href="https://'+(++entrances===1?'expired':'fresh')+'.example/">线路入口</a>'};
  if(url==='https://expired.example/')throw Object.assign(Error('fetch failed'),{cause:{code:'ETIMEDOUT'}});
  assert.equal(url,'https://fresh.example/');return {url,text:content};
 });
 assert.equal(result.url,'https://fresh.example/');assert.equal(entrances,2);assert.equal(calls.filter(url=>url==='https://expired.example/').length,2);
 assert.match(result.navigation[0].label,/重新识别/);
});

test('public line rediscovery remains bounded and never retries unsafe or challenge responses',async()=>{
 let calls=0,entrances=0;
 await assert.rejects(discoverEntry('https://entry.example/',options,async url=>{calls++;if(url==='https://entry.example/'){entrances++;return {url,text:'<a href="https://expired.example/">线路入口</a>'};}throw Error('fetch failed');}),/未找到/);
 assert.equal(entrances,2);assert.equal(calls,6);
 calls=0;await assert.rejects(discoverEntry('https://entry.example/',options,async url=>{calls++;if(url==='https://entry.example/')return {url,text:'<a href="https://expired.example/">线路入口</a>'};throw Error('fetch failed');},{maxRequests:3}),/已检查 3 个页面/);assert.equal(calls,3);
 for(const code of ['UNSAFE_SOURCE_URL','ENTRY_HUMAN_VERIFICATION']){
  entrances=0;await assert.rejects(discoverEntry('https://entry.example/',options,async url=>{if(url==='https://entry.example/'){entrances++;return {url,text:'<a href="https://blocked.example/">线路入口</a>'};}throw Object.assign(Error('blocked'),{code});}),/blocked/);assert.equal(entrances,1);
 }
});

test('008111 literal base64 pipe-domain dispatcher is decoded without evaluating its script',async()=>{
 const dispatcher=String.raw`var jumpcdn=1;function gotourl(){var bajm1=atob('${btoa('window.location.href=')}');var bajm2=atob('${btoa('https://tail|example/')}');bajm2=bajm2.replace(/\|/g,'.');var bajm3=bajm1+'"'+bajm2+'";';eval(bajm3);};gotourl();`;
 assert.equal(navigationLinks('<script>'+dispatcher+'</script>','https://dispatch.example/api.2.JS','绝杀一尾')[0].url,'https://tail.example/');
 assert.deepEqual(navigationLinks('<script>'+dispatcher.replace(btoa('window.location.href='),btoa('document.cookie='))+'</script>','https://dispatch.example/api.2.JS','绝杀一尾'),[]);
 const name='008111.com【绝杀一尾】',body='<section><h2>'+name+'</h2><p>289期:绝杀一尾【555尾】开:蛇38准</p><p>310期:绝杀一尾【222尾】开:？00准</p></section>',pages={'https://entry.example/':'<script src="/entry.js"></script>','https://entry.example/entry.js':dispatcher,'https://tail.example/':'<a href="/tail">绝杀一尾</a>','https://tail.example/tail':body};
 const result=await discoverEntry('https://entry.example/',{name,keyword:name,kind:'杀尾',sample:'289期:绝杀一尾【555尾】开:蛇38准'},async url=>{assert.ok(url in pages,url);return {url,text:pages[url]};});assert.equal(result.url,'https://tail.example/tail');assert.match(result.text,/310期/);
 await assert.rejects(discoverEntry('https://tail.example/',{name,keyword:name,kind:'杀尾',sample:'289期:绝杀一尾【555尾】开:蛇38准'},async url=>({url,text:'<a href="/a">绝杀一尾</a><a href="/b">绝杀一尾</a>'})),/多个同名栏目/);
});
test('880555 multiline frame template is parsed as published text, without executing it',async()=>{
 const multiline=router.replace('/seryuq/','/payloads/').replace('${suffix','${\n      suffix').replace(': ""}',': ""\n    }');
 const links=navigationLinks('<script>'+multiline+'</script>','https://line.example/#dh','六合宝典【必开㊱码】');assert.equal(links[0].url,'https://line.example/payloads/dh.html');
 assert.deepEqual(navigationLinks('<script>'+multiline+'</script>','https://line.example/#admin','六合宝典【必开㊱码】'),[]);
});

test('one verified-entry line requiring a challenge does not prevent checking another published line',async()=>{
 const calls=[],pages={'http://entry.example/':'<a href="https://blocked.example/">线路入口1</a><a href="https://working.example/">线路入口2</a>','https://blocked.example/':'<title>安全验证</title>请拖动滑块','https://working.example/':content};
 const result=await discoverEntry('http://entry.example/',options,async url=>{calls.push(url);assert.ok(url in pages);return {url,text:pages[url]};});
 assert.equal(result.url,'https://working.example/');assert.deepEqual(calls,Object.keys(pages));
 const blocked=async url=>({url,text:url==='http://entry.example/'?pages[url]:'<title>安全验证</title>请拖动滑块'});
 await assert.rejects(discoverEntry('http://entry.example/',options,blocked),error=>error.code==='ENTRY_HUMAN_VERIFICATION');
 let attempts=0;await assert.rejects(discoverEntry('http://entry.example/',options,async url=>{attempts++;return blocked(url);},{maxRequests:2}),error=>error.code==='ENTRY_HUMAN_VERIFICATION');assert.equal(attempts,2);
});
