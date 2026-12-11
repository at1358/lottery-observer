#!/usr/bin/env node
import {X509Certificate} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export function certificateHealth(pem,{now=Date.now(),ip='8.134.37.202'}={}){
 const cert=new X509Certificate(pem),expires=Date.parse(cert.validTo),remainingSeconds=Math.floor((expires-now)/1000);
 const validIp=cert.checkIP(ip)===ip,notBefore=Date.parse(cert.validFrom);
 return {ip,expiresAt:new Date(expires).toISOString(),remainingSeconds,remainingDays:Number((remainingSeconds/86400).toFixed(2)),healthy:validIp&&now>=notBefore&&remainingSeconds>=3*86400};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{if(process.argv.length>3)throw Error('INVALID_ARGUMENTS');const result=certificateHealth(readFileSync(process.argv[2]||'/etc/letsencrypt/live/8.134.37.202/fullchain.pem'));console.log(JSON.stringify(result));if(!result.healthy){console.error('ALERT: IP certificate invalid or less than 3 days remain');process.exitCode=1;}}
 catch{console.error('ALERT: unable to read a valid IP certificate');process.exitCode=1;}
}
