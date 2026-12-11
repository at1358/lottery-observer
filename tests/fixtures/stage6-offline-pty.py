"""Linux private-copy rehearsal only; credentials stay in anonymous IPC/PTY."""
import json, os, pty, select, subprocess, sys, termios, time, re
data = json.load(sys.stdin)
if os.getuid() != 0 or not data['command'][1].startswith('/root/private/stage6-'):
    raise SystemExit('PRIVATE_REHEARSAL_REQUIRED')
master, slave = pty.openpty()
attr = termios.tcgetattr(slave); attr[3] &= ~termios.ECHO; termios.tcsetattr(slave, termios.TCSANOW, attr)
process = subprocess.Popen(data['command'], stdin=slave, stdout=slave, stderr=slave, close_fds=True)
os.close(slave); buffer = b''; sent = False; confirmed = False; deadline = time.monotonic()+30
while time.monotonic() < deadline:
    readable, _, _ = select.select([master], [], [], .1)
    if readable:
        try: chunk = os.read(master, 65536)
        except OSError: break
        if not chunk: break
        buffer += chunk; text = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', buffer.decode('utf8', errors='replace'))
        if not sent and ('密码（不显示）' in text or '解密口令（不显示）' in text):
            os.write(master, (data['password']+'\n').encode()); sent = True
        lines = text.replace('\r', '').split('\n')
        if sent and not confirmed:
            for line in lines:
                if line.startswith(('ENABLE TENANCY ', 'RESTORE AUTOMATION ', 'RESTORE LEGACY ')):
                    os.write(master, (line+'\n').encode()); confirmed = True; break
    if process.poll() is not None and not readable: break
if process.poll() is None: process.kill()
code = process.wait(); os.close(master)
results=[]
for line in buffer.decode('utf8', errors='replace').replace('\r','').split('\n'):
    try:
        value=json.loads(line)
        if isinstance(value,dict) and ('enabled' in value or 'dryRun' in value or 'wouldRestore' in value or 'restored' in value): results.append(value)
    except ValueError: pass
print(json.dumps({'exitCode':code,'passwordPrompt':sent,'confirmed':confirmed,'results':results}))
