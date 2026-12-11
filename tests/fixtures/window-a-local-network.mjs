// Only loaded by the isolated old-version compatibility process.
import net from 'node:net';import {writeFileSync} from 'node:fs';
if(!process.env.QA_LOCAL_NETWORK_FILE||!process.env.DATA_DIR||!process.env.DATA_DIR.includes('observer-tenancy-test-'))throw Error('LOCAL_TEST_REQUIRED');
let denied=0;const original=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){let first=args[0];if(Array.isArray(first))first=first[0];const host=typeof first==='object'?first.host:typeof args[1]==='string'?args[1]:'localhost';if(!['127.0.0.1','::1','localhost'].includes(host||'localhost')){denied++;writeFileSync(process.env.QA_LOCAL_NETWORK_FILE,JSON.stringify({denied}));throw Error('LOCAL_TEST_EXTERNAL_NETWORK_DENIED');}return original.apply(this,args);};
writeFileSync(process.env.QA_LOCAL_NETWORK_FILE,JSON.stringify({denied}));
