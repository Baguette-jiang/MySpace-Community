"""Create the local source distribution and release checksums. No Git or network access."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import zipfile

root = Path(__file__).resolve().parents[1]
release = root/'release'
package = json.loads((root/'package.json').read_text(encoding='utf8'))
version = package['version']
if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9a-z.]+)?',version):
    raise ValueError('Unsafe version')
label = 'MySpace-Community-'+version
items = (root/'scripts/source-files.txt').read_text(encoding='utf-8-sig').splitlines()
source = release/(label+'-source.zip')
apk = release/(label+'-android.apk')
win = release/(label+'-win-x64.zip')
setup = release/(label+'-win-x64-Setup.exe')

def ensure(ok,message):
    if not ok: raise ValueError(message)

def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def check_file(name,content):
    parts=PurePosixPath(name).parts
    ensure(not set(parts).intersection({'.git','.local','node_modules','data','backups',
          'community-data','community-backups','.npm-cache','test-results','coverage'}),
          'Unexpected private folder: '+name)
    ensure(not re.search(r'(?i)(?:^|/)(?:\.env[^/]*|password\.txt|.*\.(?:p12|pem|jks|sqlite\S*|key|keystore|bak|log|db|part|dump|map))$',name),
           'Unexpected file: '+name)
    # Dependencies can contain standalone PEM headers for parsing and serialization.
    # Reject a header followed by key material, including JS-escaped line breaks.
    ensure(not re.search(rb'-----BEGIN (?:[A-Z0-9-]+ )*PRIVATE KEY-----(?:\s|\\[nr])*[a-zA-Z0-9+/]{16}', content),
           'Review possible private key: '+name)
    ensure(b'SQLite format 3\x00' not in content, 'Review possible database: '+name)
    if not name.endswith(('.exe','.png','.woff','.woff2','.ttf','.arsc')):
        ensure(not re.search(rb'(?i)[a-z]:[\\/]+Users[\\/]+[^/\\\s]+',content), 'User path: '+name)
        ensure(not re.search(rb'(?:gh[pousr]_|sk-)[0-9a-zA-Z_-]{32,}',content),'Review possible token: '+name)

def validate_package(file,prefix):
    with zipfile.ZipFile(file) as z:
        ensure(z.testzip() is None,'Bad CRC: '+file.name)
        expected={prefix+p.relative_to(root/'dist').as_posix():p for p in (root/'dist').rglob('*') if p.is_file()}
        ensure({f for f in z.namelist() if f.startswith(prefix)}==set(expected),'Package does not match dist: '+file.name)
        for name in z.namelist():
            if name in ('runtime/node.exe','MySpace.exe'):continue
            content=z.read(name)
            check_file(name,content)
            if name in expected:ensure(content==expected[name].read_bytes(),'Stale build: '+name)

ensure(len(items)==len(set(i.lower() for i in items)), 'Duplicate source manifest entry')
ensure({'LICENSE','README.md','package-lock.json','scripts/source-files.txt','windows/Launcher.cs',
        'android/AndroidManifest.xml','scripts/archive.py'}.issubset(items),'Missing required source')
lock=json.loads((root/'package-lock.json').read_text(encoding='utf8'))['packages']['']
for field in ('version','name','license','dependencies','optionalDependencies','devDependencies'):
    ensure(package[field]==lock[field], 'Check package-lock.json: '+field)
ensure(package['license']=='MIT','Check project license')
validate_package(win,'dist/')
validate_package(apk,'assets/')
ensure(apk.with_suffix('.apk.sha256').read_text().split()[0]==sha(apk),'APK digest mismatch')
ensure(setup.is_file(),'Missing Windows installer')
out=source.with_suffix('.zip.tmp')
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name in sorted(items):
        path=root/name
        ensure(path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(root)
               and path.resolve().relative_to(root).as_posix()==name, 'Check source path: '+name)
        ensure(name.split('/')[0] not in ('release','dist') and path.suffix.lower() not in
               ('.exe','.zip','.apk','.dll','.jar'), 'Unexpected build product in sources: '+name)
        content=path.read_bytes()
        check_file(name,content)
        info=zipfile.ZipInfo(label+'/'+name, (2026,1,1,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o100644 << 16
        z.writestr(info, content)
with zipfile.ZipFile(out) as z:
    ensure(z.testzip() is None and len(z.namelist())==len(items),'Invalid source archive')
os.replace(out,source)
guide=release/'先读我.txt'
guide.write_bytes((root/'docs/先读我.txt').read_bytes())
sums=release/'SHA256SUMS.txt'
sums.write_text(''.join(sha(f)+'  '+f.name+'\n' for f in (setup,win,apk,source,guide)), encoding='utf8')
print('Source files:',len(items))
print(sums.read_text(encoding='utf8'))
