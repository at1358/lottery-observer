import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
// Build in a separate directory to avoid mixing Linux and Sites publication outputs.
const result=spawnSync(process.execPath,['node_modules/vinext/dist/cli.js','build'],{stdio:'inherit',env:{...process.env,OBSERVER_TARGET:'node'}});
if(result.status!==0)process.exit(result.status||1);
if(!existsSync('dist/standalone/server.js'))throw Error('Node standalone output was not generated');
// Offline Linux upgrade tooling uses native ESM modules outside the server
// bundle; include its dependencies without changing the D1 migration chain.
mkdirSync('dist/standalone/lib',{recursive:true});
cpSync('lib/tenancy','dist/standalone/lib/tenancy',{recursive:true});
const entry='dist/standalone/server.js';
const originalEntry=readFileSync(entry,'utf8');
if(!originalEntry.includes('import { join }'))throw Error('Cannot install verified socket boundary in standalone server');
writeFileSync(entry,originalEntry.replace('import { join }',"import {installSocketContext} from './lib/tenancy/socket-context.mjs';\nimport {createReadinessGuard} from './lib/tenancy/readiness.mjs';\ninstallSocketContext({guard:createReadinessGuard()});\nimport { join }"));
cpSync('lib/password.mjs','dist/standalone/lib/password.mjs');
cpSync('lib/session-policy.mjs','dist/standalone/lib/session-policy.mjs');
cpSync('lib/legacy-defaults.mjs','dist/standalone/lib/legacy-defaults.mjs');
cpSync('lib/csv.mjs','dist/standalone/lib/csv.mjs');
mkdirSync('dist-linux',{recursive:true});cpSync('dist/standalone','dist-linux',{recursive:true});cpSync('drizzle','dist-linux/drizzle',{recursive:true});
cpSync('deploy/tick.mjs','dist-linux/tick.mjs');
cpSync('deploy/tick-driver.mjs','dist-linux/tick-driver.mjs');
cpSync('deploy/import-backup.mjs','dist-linux/import-backup.mjs');
cpSync('deploy','dist-linux/deploy',{recursive:true});
console.log('Linux application: dist-linux/server.js. Set DATA_DIR, BOOTSTRAP_ADMIN_TOKEN and COLLECTOR_SERVICE_TOKEN before starting.');
