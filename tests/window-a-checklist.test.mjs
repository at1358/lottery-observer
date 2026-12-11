import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
const document=readFileSync('deploy/TENANCY-WINDOW-A.md','utf8').replaceAll('\r\n','\n');
const blocks=[...document.matchAll(/```bash\n([\s\S]*?)```/g)].map(match=>match[1]);
const bootstrap=blocks[0],helpers=bootstrap.match(/cat <<'WINDOW_A_FUNCTIONS'\n([\s\S]*?)\nWINDOW_A_FUNCTIONS/)[1];
const bash=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash';
const posix=value=>value.replaceAll('\\','/').replace(/^([A-Za-z]):/,(_match,drive)=>'/'+drive.toLowerCase());
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
function run(code){const result=spawnSync(bash,['--noprofile','--norc','-c',code],{encoding:'utf8',windowsHide:true,timeout:15000});assert.equal(result.status,0,result.stderr+result.stdout);return result;}
function fixture(){const directory=mkdtempSync(path.join(tmpdir(),'window-a-checklist-')),root=posix(directory),backup=path.join(directory,'backup-first');mkdirSync(backup);writeFileSync(path.join(backup,'a0-complete'),'');writeFileSync(path.join(backup,'period-observer.conf'),'original-http\n');writeFileSync(path.join(directory,'nginx.https.conf'),'normal-https\n');writeFileSync(path.join(directory,'nginx.test.conf'),'temporary-test\n');writeFileSync(path.join(directory,'site.conf'),'original-http\n');const env=path.join(directory,'env.sh');writeFileSync(env,`umask 077\nA_DIR=${quote(root)}\nBACKUP_DIR=${quote(root+'/backup-first')}\nNGINX_SITE=${quote(root+'/site.conf')}\nEVENTS=${quote(root+'/events')}\n`+helpers);return {directory,root,env:quote(root+'/env.sh'),read(file){return readFileSync(path.join(directory,file),'utf8');},close(){assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir())+path.sep));assert.match(path.basename(directory),/^window-a-checklist-/);rmSync(directory,{recursive:true,force:true});}};}
const stubs=`diff() { printf 'DIFF\\n' >> "$EVENTS"; command diff "$@"; }
a_confirm() { printf 'CONFIRM\\n' >> "$EVENTS"; return 0; }
install() { printf 'INSTALL\\n' >> "$EVENTS"; case "\${!#}" in "$A_DIR"/*) command install "$@" ;; *) return 1 ;; esac; }
nginx() { printf 'TEST\\n' >> "$EVENTS"; return 0; }
systemctl() { test "$*" = 'reload nginx' || return 1; printf 'RELOAD\\n' >> "$EVENTS"; }
`;
test('A0 persists timestamp and all cross-block state across new shells, and refuses to overwrite an existing session',()=>{
 const directory=mkdtempSync(path.join(tmpdir(),'window-a-checklist-init-')),session=path.join(directory,'session'),root=posix(session);try{
  // Git Bash cannot apply POSIX directory modes to these Windows temp ACLs.
  // Only mode operations are stubbed on Windows; all state/file I/O is real.
  const permissions=process.platform==='win32'?`install() { test "$1" = -d && test "\${!#}" = "$A_DIR" && command mkdir -p "$A_DIR"; }\nchmod() { test "$1" = 600; }\n`:'';
  const initial=bootstrap.replaceAll('/root/private/window-a',root);run(permissions+"id() { printf '0\\n'; }\n"+initial);
  const file=path.join(session,'env.sh'),before=readFileSync(file,'utf8');assert.match(before,/BACKUP_DIR=.*backup-\d{8}T\d{6}Z/);for(const name of ['NODE_BIN','NGINX_SITE','MONITOR_ROOT','MONITOR_COMMIT','MONITOR_SHA256','MONITOR_ARCHIVE','MONITOR_SOURCE','WEBROOT','PROBE','MOBILE_MODE','TESTER_IPV4','APK_SHA256'])assert.match(before,new RegExp('^'+name+'=','m'));
  run(permissions+`source ${quote(root+'/env.sh')}\na_save MOBILE_MODE external && a_save TESTER_IPV4 93.184.216.34`);
  const result=run(`source ${quote(root+'/env.sh')}\nprintf '%s|%s|%s' "$BACKUP_DIR" "$MOBILE_MODE" "$TESTER_IPV4"`);assert.ok(result.stdout.endsWith('|external|93.184.216.34'));const backupLine=before.split('\n').find(line=>line.startsWith('BACKUP_DIR='));assert.ok(readFileSync(file,'utf8').includes(backupLine));
  const inherited=run(`set -e\nsource ${quote(root+'/env.sh')}\na_check false\nprintf SHELL_ALIVE`);assert.match(inherited.stderr,/STOP/);assert.match(inherited.stdout,/SHELL_ALIVE/);
  const saved=readFileSync(file,'utf8'),repeated=run(permissions+"id() { printf '0\\n'; }\n"+initial+"\nprintf 'SHELL_ALIVE\\n'\n");assert.match(repeated.stderr,/STOP/);assert.match(repeated.stdout,/SHELL_ALIVE/);assert.equal(readFileSync(file,'utf8'),saved);
  if(process.platform!=='win32')assert.equal(spawnSync('stat',['-c','%a',file],{encoding:'utf8'}).stdout.trim(),'600');
 }finally{assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir())+path.sep));assert.match(path.basename(directory),/^window-a-checklist-init-/);rmSync(directory,{recursive:true,force:true});}
});
test('configuration replacement always diffs then confirms then installs, validates and reloads',()=>{const f=fixture();try{
 run(`source ${f.env}\n${stubs}\na_replace_nginx "$A_DIR/nginx.https.conf"`);assert.equal(f.read('site.conf'),'normal-https\n');assert.equal(f.read('events'),'DIFF\nCONFIRM\nINSTALL\nTEST\nRELOAD\n');
 }finally{f.close();}});
test('no terminal confirmation, diff failure or changed candidate stops without installation and leaves the shell alive',()=>{
 for(const mode of ['no-tty','diff-failed','changed']){const f=fixture();try{let mock='';if(mode==='diff-failed')mock='diff() { return 2; }';if(mode==='changed')mock='a_confirm() { printf changed > "$A_DIR/nginx.https.conf"; return 0; }';
  const result=run(`source ${f.env}\ninstall() { printf 'UNEXPECTED_INSTALL' >> "$EVENTS"; return 1; }\nnginx() { return 1; }\nsystemctl() { return 1; }\n${mock}\na_replace_nginx "$A_DIR/nginx.https.conf"\nprintf 'SHELL_ALIVE\\n'`);assert.match(result.stderr,/STOP/);assert.match(result.stdout,/SHELL_ALIVE/);assert.equal(f.read('site.conf'),'original-http\n');assert.equal(existsSync(path.join(f.directory,'events')),false);
 }finally{f.close();}}
});
test('failed nginx validation never reloads; reconnecting can restore A4 HTTPS, while full rollback separately restores original HTTP',()=>{const f=fixture();try{
 const failed=run(`source ${f.env}\n${stubs}\nnginx() { printf 'TEST_FAILED\\n' >> "$EVENTS"; return 1; }\na_replace_nginx "$A_DIR/nginx.test.conf"\nprintf 'SHELL_ALIVE\\n'`);assert.match(failed.stderr,/STOP/);assert.match(failed.stdout,/SHELL_ALIVE/);assert.equal(f.read('site.conf'),'temporary-test\n');assert.ok(!f.read('events').includes('RELOAD'));
 run(`source ${f.env}\n${stubs}\nrestore_a4`);assert.equal(f.read('site.conf'),'normal-https\n');run(`source ${f.env}\n${stubs}\nrollback_a`);assert.equal(f.read('site.conf'),'original-http\n');assert.equal(f.read('backup-first/period-observer.conf'),'original-http\n');assert.equal(f.read('nginx.https.conf'),'normal-https\n');
 }finally{f.close();}});
test('checklist guards every later server block, retains snap backup, requires external mobile check, and uses A4 as test baseline',()=>{
 for(const block of blocks){assert.ok(!/\bexit(?:\s|;|$)/.test(block));assert.ok(!/\bset\s+-[^\n]*e/.test(block));}
 assert.match(bootstrap,/chmod 600/);assert.match(bootstrap,/install -d -m 700/);
 for(const block of blocks.slice(1)){const firstFunction=block.match(/\w+\(\) \{\n([^\n]+)/);if(firstFunction)assert.match(firstFunction[1],/source \/root\/private\/window-a\/env\.sh/);else assert.match(block.trim(),/^source \/root\/private\/window-a\/env\.sh/);}
 assert.equal((helpers.match(/install -m 644 .*"\$NGINX_SITE"/g)||[]).length,1);assert.ok(helpers.indexOf('diff -u')<helpers.indexOf('a_confirm \'负责人确认 diff'));assert.ok(helpers.indexOf('a_confirm \'负责人确认 diff')<helpers.indexOf('install -m 644'));
 assert.ok(!/systemctl (?:disable|stop)[^\n]*snap\.certbot/.test(document));assert.match(document,/systemctl enable --now snap\.certbot\.renew\.timer/);assert.match(document,/手机关闭Wi-Fi，走移动数据/);assert.match(document,/固定家庭Wi-Fi/);
 const a7=document.split('## A7.')[1].split('## A8.')[0];assert.ok(!/rollback_a\s*(?:\|\||;)/.test(a7));assert.match(a7,/sys\.argv\[2\]/);assert.ok(!a7.includes('tenancy-https-window-a.conf.example'));assert.match(a7,/restore_a4/);
});
test('public webroot and probe use only a temporary 022 mask, while later private writes retain 077',()=>{const f=fixture();try{
 const prepare=blocks.find(block=>block.startsWith('a2_prepare()')),apply=blocks.find(block=>block.startsWith('a2_apply()'));
 const directories=prepare.split('\n').find(line=>line.includes('( umask 022;')),probe=apply.split('\n').find(line=>line.includes('( umask 022;'));
 assert.ok(directories&&probe);assert.match(probe,/chmod 644/);
 const chmod=process.platform==='win32'?'return 0':'command chmod "$@"';
 const result=run(`source ${f.env}\nWEBROOT="$A_DIR/public"\nPROBE=public-probe\ninstall() { printf 'DIR_MASK=%s\\n' "$(umask)"; command mkdir -p "$WEBROOT/.well-known/acme-challenge"; }\nchmod() { test "$1" = 644 && test "$2" = "$WEBROOT/.well-known/acme-challenge/$PROBE" || return 1; printf 'PROBE_MODE_REQUEST=644\\n'; ${chmod}; }\npublic_operations() {\n${directories}\nprintf 'AFTER_DIR_MASK=%s\\n' "$(umask)"\n${probe}\nprintf 'AFTER_PROBE_MASK=%s\\n' "$(umask)"\nprintf private > "$A_DIR/private-state"\n}\npublic_operations`);
 assert.match(result.stdout,/DIR_MASK=0022/);assert.match(result.stdout,/AFTER_DIR_MASK=0077/);assert.match(result.stdout,/AFTER_PROBE_MASK=0077/);assert.match(result.stdout,/PROBE_MODE_REQUEST=644/);assert.equal(f.read('public/.well-known/acme-challenge/public-probe'),'public-probe\n');
 if(process.platform!=='win32'){assert.equal(spawnSync('stat',['-c','%a',path.join(f.directory,'private-state')],{encoding:'utf8'}).stdout.trim(),'600');assert.equal(spawnSync('stat',['-c','%a',path.join(f.directory,'public/.well-known/acme-challenge/public-probe')],{encoding:'utf8'}).stdout.trim(),'644');}
 for(const name of ['a3_dry_run()','a3_issue()'])assert.match(blocks.find(block=>block.startsWith(name)),/runuser -u www-data -- test -x/);
 }finally{f.close();}});
