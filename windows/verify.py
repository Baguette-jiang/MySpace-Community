"""Run the actual installer and launcher in test modes, strictly within a fresh project directory."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import build_opener, ProxyHandler, Request
import zipfile

root = Path(__file__).resolve().parents[1]
release = root/'release'
version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
name = 'MySpace-Community-'+version+'-win-x64'
setup = release/(name+'-Setup.exe')
opener = build_opener(ProxyHandler({}))
hidden = subprocess.CREATE_NO_WINDOW

def ensure(ok, msg):
    if not ok:
        raise RuntimeError(msg)

@contextmanager
def service(app, data):
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port = s.getsockname()[1]
    def api(method,value=None):
        payload = None if value is None else json.dumps(value).encode()
        req = Request('http://127.0.0.1:'+str(port)+'/api/'+method, payload,
                      {'X-MySpace':'1','Content-Type':'application/json'})
        with opener.open(req,timeout=6) as response:
            return json.load(response)
    env = dict(os.environ, MYSPACE_COMMUNITY_PORT=str(port), MYSPACE_COMMUNITY_PARENT='1',
               MYSPACE_COMMUNITY_DATA=str(data/'data'), MYSPACE_COMMUNITY_BACKUPS=str(data/'backups'),
               NODE_ENV='test', MYSPACE_SYNC_TEST='loopback')
    env.pop('NODE_PATH',None)
    env.pop('NODE_OPTIONS',None)
    with subprocess.Popen([app/'runtime/node.exe','runtime/server.cjs'],cwd=app,env=env,
                          stdin=subprocess.PIPE,creationflags=hidden) as server:
        try:
            for _ in range(60):
                ensure(server.poll() is None,'Early service exit')
                try:
                    if api('health')['app']=='myspace-community': break
                except OSError: time.sleep(0.15)
            else: raise TimeoutError('Startup')
            yield api
        finally:
            server.stdin.close()
            try:
                server.wait(10)
            except subprocess.TimeoutExpired:
                server.kill()
                raise
            ensure(server.returncode==0,'Unclean exit')

(root/'.local').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root/'.local',prefix='win-check-') as d:
    tmp = Path(d)/'含空格 的目录'
    tmp.mkdir()
    app = tmp/'MySpace'
    for _ in range(2):
        subprocess.run([setup,'--extract'],cwd=tmp,creationflags=hidden,check=True,timeout=60)
    with zipfile.ZipFile(release/(name+'.zip')) as z:
        ensure(z.testzip() is None,'ZIP CRC failed')
        ensure(set(z.namelist())=={p.relative_to(app).as_posix() for p in app.rglob('*') if p.is_file()},
               'Installer and ZIP differ')
        for f in z.namelist():
            payload = z.read(f)
            ensure(payload==(app/f).read_bytes(),'Asset mismatch: '+f)
            if f.startswith('dist/'):
                ensure(payload==(root/f).read_bytes(),'Stale web asset: '+f)
    subprocess.run([app/'MySpace.exe','--check'],cwd=tmp,creationflags=hidden,check=True,timeout=45)
    print('Verified Windows Setup extraction, same-version reinstall, ZIP, launcher, clean shutdown')
    profile=tmp/'test'
    with service(app,profile) as api:
        state=api('main/state')
        ensure(not state['items'] and state['rev']==0,'Expected empty initial state')
        item=next(i for i in api('demo/state')['items'] if i['kind']=='inbox').copy()
        item['title']='离线记录测试'
        saved=api('main/change',dict(rev=0,items=[item]))['items'][0]
        snapshot=next(s['name'] for s in api('main/backup',{})['snapshots'] if s['name'].startswith('manual-'))
        ensure('qr' in api('main/sync',dict(op='open', address='192.168.100.100')),'Test-only loopback failed')
    with service(app,profile) as api:
        ensure(api('main/state')['items']==[saved],'Persistence failed')
        changed=api('main/change',dict(rev=1,items=[dict(saved,title='编辑后')]))
        back=api('main/restore',dict(rev=changed['rev'],name=snapshot))
        ensure(back['items']==[saved],'Snapshot roundtrip failed')
    print('Verified isolated writes, restart, bundled loopback pairing, backup and restore')
