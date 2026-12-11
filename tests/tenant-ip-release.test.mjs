import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {X509Certificate} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {requireTenantHttps} from '../lib/tenancy/https-policy.mjs';
import {authenticateOffline,enableReadiness} from '../lib/tenancy/offline-admin.mjs';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {certificateHealth} from '../deploy/check-ip-certificate.mjs';
const origin='https://8.134.37.202';
test('IP HTTPS origin works through verified TLS or trusted loopback proxy; forged Host and forwarded host fail',()=>{
 const config={publicOrigin:origin,trustedProxy:true,remoteAddress:'127.0.0.1'},headers={host:'8.134.37.202','x-forwarded-proto':'https','x-forwarded-host':'8.134.37.202'};
 requireTenantHttps(new Request(origin+'/api/state',{headers:{host:'8.134.37.202'}}),{publicOrigin:origin,tlsVerified:true});
 requireTenantHttps(new Request('http://8.134.37.202/api/state',{headers}),config);
 for(const change of [{host:'attacker.example'},{'x-forwarded-host':'attacker.example'},{'x-forwarded-host':'8.134.37.202:9443'},{'x-forwarded-proto':'http'}])assert.throws(()=>requireTenantHttps(new Request('http://8.134.37.202/api/state',{headers:{...headers,...change}}),config),e=>e.status===403);
 assert.throws(()=>requireTenantHttps(new Request('http://8.134.37.202/api/state',{headers}),{...config,remoteAddress:'8.8.8.8'}),e=>e.status===403);
});
test('offline readiness accepts the exact production IP HTTPS origin after superadmin confirmation',async()=>{
 const f=await tenantFixture();try{const grant=await authenticateOffline(f.db,'admin',f.password,'readiness');const result=enableReadiness(f.db,grant,{origin,stages:'1,2,3,4,5,6',confirmation:'explicit local IP confirmation',expectedConfirmation:'explicit local IP confirmation'});assert.equal(result.origin,origin);assert.equal(result.enabled,true);assert.ok(f.db.prepare("SELECT 1 FROM platform_audit_logs WHERE action='offline-release-readiness'").get());}finally{f.close();}
});
test('IP nginx template binds exact host and certificate, omits HSTS, and limits HTTP exceptions to challenge/manifest/new APK',()=>{
 const text=readFileSync('deploy/tenancy-https.conf.example','utf8'),http=text.split('server {')[1];assert.ok(!text.includes('observer.example.com'));assert.ok(!text.includes('Strict-Transport-Security'));assert.equal((text.match(/server_name 8\.134\.37\.202;/g)||[]).length,2);assert.ok(text.includes('/live/8.134.37.202/fullchain.pem'));assert.ok(text.includes('if ($host != 8.134.37.202) { return 444; }'));assert.ok(!http.includes('proxy_pass'));for(const part of ['/.well-known/acme-challenge/','location = /app-downloads/latest.json','location = /app-downloads/PeriodObserver-1.2.0.apk','return 308 https://8.134.37.202$request_uri'])assert.ok(http.includes(part));assert.ok(!http.includes('location ^~ /app-downloads/'));
});
test('daily certificate health checks SAN, activation and the 3-day boundary, failing closed on missing or invalid certificates',()=>{
 const file='tests/fixtures/ip-test-certificate.pem',pem=readFileSync(file),cert=new X509Certificate(pem),end=Date.parse(cert.validTo),start=Date.parse(cert.validFrom);
 assert.equal(certificateHealth(pem,{now:end-3*86400000}).healthy,true);assert.equal(certificateHealth(pem,{now:end-3*86400000+1000}).healthy,false);assert.equal(certificateHealth(pem,{now:end+1000}).healthy,false);assert.equal(certificateHealth(pem,{now:start-1000}).healthy,false);assert.equal(certificateHealth(pem,{now:end-4*86400000,ip:'8.8.8.8'}).healthy,false);assert.throws(()=>certificateHealth('invalid'));
 const child=spawnSync(process.execPath,['deploy/check-ip-certificate.mjs','/never/existing/ip-cert.pem'],{encoding:'utf8'});assert.equal(child.status,1);assert.match(child.stderr,/ALERT/);const unit=readFileSync('deploy/period-observer-cert-check.service','utf8');assert.match(unit,/OnFailure=period-observer-cert-alert@%n.service/);assert.match(readFileSync('deploy/period-observer-cert-check.timer','utf8'),/OnCalendar=.*09:00:00/);
});

test('maintenance applies only to HTTPS business locations, preserving ACME and public APK updates',()=>{
 const text=readFileSync('deploy/tenancy-https.conf.example','utf8'),https=text.split('server {')[2],beforeLocations=https.slice(0,https.indexOf('    location '));
 assert.ok(!beforeLocations.includes('/run/period-observer-maintenance'));
 const locations=[...https.matchAll(/    location ([^\n]+)\{([\s\S]*?)(?=\n    location |\n}\s*$)/g)];
 for(const [,_route,body] of locations){const business=body.includes('proxy_pass');assert.equal(body.includes('/run/period-observer-maintenance'),business);}
 assert.equal(locations.filter(([,route])=>/app-downloads|acme-challenge/.test(route)).length,2);
});
