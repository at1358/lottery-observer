"""Exercise migration JSON redirection and rollback --report on a private copy."""
import json, os, pathlib, pty, secrets, select, shutil, subprocess, sys, termios, time
root=pathlib.Path(sys.argv[1]).resolve(); node=sys.argv[2]
if os.getuid()!=0 or not str(root).startswith('/root/private/stage6-'): raise SystemExit('PRIVATE_REHEARSAL_REQUIRED')
work=root/('cli-'+secrets.token_hex(8)); work.mkdir(mode=0o700); database=work/'observer.sqlite'; shutil.copyfile(root/'original.sqlite',database); os.chmod(database,0o600)
password=secrets.token_hex(24)
def invoke(command,migration=False):
    master,slave=pty.openpty(); attrs=termios.tcgetattr(slave);attrs[3]&=~termios.ECHO;termios.tcsetattr(slave,termios.TCSANOW,attrs)
    report=open(work/'migration.json','wb') if migration else None
    child=subprocess.Popen(command,stdin=slave,stdout=report if report else slave,stderr=slave,close_fds=True);os.close(slave)
    data=b''; first=False;second=False;confirmed=False;end=time.monotonic()+40
    while time.monotonic()<end:
        ready,_,_=select.select([master],[],[],.1)
        if ready:
            try: chunk=os.read(master,65536)
            except OSError: break
            if not chunk:break
            data+=chunk;text=data.decode('utf8',errors='replace')
            if not first and (('输入加密备份口令' in text) if migration else ('快照解密口令' in text)):
                os.write(master,(password+'\n').encode());first=True
            if migration and first and not second and '再次输入' in text:
                os.write(master,(password+'\n').encode());second=True
            if not migration and not confirmed:
                for line in text.replace('\r','').split('\n')[:-1]:
                    if line.startswith('RESTORE LEGACY '):os.write(master,(line+'\n').encode());confirmed=True;break
        if child.poll() is not None and not ready:break
    if child.poll() is None:child.kill()
    code=child.wait();os.close(master)
    if report:report.close()
    return code
start=time.monotonic()
code=invoke([node,str(root/'app/deploy/migrate-linux-tenancy.mjs'),'--database',str(database),'--backup-directory',str(work/'encrypted'),'--promote-user','admin','--confirm-upgrade'],True)
if code:raise SystemExit('MIGRATION_CLI_FAILED')
migration=json.load(open(work/'migration.json')); rollback_report=work/'rollback.json'
code=invoke([node,str(root/'app/deploy/restore-legacy-snapshot.mjs'),'--archive',migration['backupPath'],'--output',str(work/'restored.sqlite'),'--promote-user','admin','--report',str(rollback_report)])
if code:raise SystemExit('ROLLBACK_REPORT_CLI_FAILED')
rollback=json.load(open(rollback_report));equal=all(rollback['hashVerification'][table]['sha256']==value['sha256'] and rollback['hashVerification'][table]['count']==value['count'] for table,value in migration['hashVerification'].items())
report={'completed':True,'migrationStdoutValidJson':True,'rollbackReportValidJson':True,'businessHashesEqual':equal,'sessionsCleared':rollback['sessionsRevoked'],'elapsedMs':round((time.monotonic()-start)*1000)}
with open(root/'cli-report.json','w') as f:json.dump(report,f)
os.chmod(root/'cli-report.json',0o600)
print(json.dumps(report))
if not equal:raise SystemExit(2)
