"""Build an offline, per-user Windows x64 app and installer from an explicit payload."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
windows = root / 'windows'
release = root / 'release'
release.mkdir(exist_ok=True)
(root/'.local').mkdir(exist_ok=True)
package = json.loads((root/'package.json').read_text(encoding='utf8'))
version = package['version']
if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9a-z.]+)?', version):
    raise RuntimeError('Unexpected version format')
prefix = 'MySpace-Community-' + version + '-win-x64'
csc = Path(os.environ['SystemRoot']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
node = root / 'node_modules/node-win-x64/bin/node.exe'
if not csc.is_file() or not node.is_file() or not (root/'dist/index.html').is_file():
    raise RuntimeError('Requires Windows x64 .NET Framework 4.8, npm ci and npm run build first')
expected = package['optionalDependencies']['node-win-x64']
if subprocess.check_output([node,'--version'],text=True).strip() != 'v'+expected:
    raise ValueError('Node version does not match lock file')

def run(*args):
    subprocess.run([str(a) for a in args],cwd=root,check=True,creationflags=subprocess.CREATE_NO_WINDOW)

def compile_cs(folder, unit, filename, *opts):
    run(csc, '/nologo','/noconfig','/codepage:65001','/target:winexe','/platform:x64','/optimize+',
        '/reference:System.dll','/reference:System.Core.dll','/reference:System.Drawing.dll',
        '/reference:System.Windows.Forms.dll','/reference:Microsoft.CSharp.dll',
        '/out:'+str(folder/filename),*opts,windows/(unit+'.cs'),folder/'Version.cs')

with tempfile.TemporaryDirectory(dir=root/'.local',prefix='windows-') as td:
    tmp = Path(td)
    (tmp/'Version.cs').write_text(
        'using System.Reflection;\n[assembly: AssemblyProduct("自留地通用版")]\n'
        '[assembly: AssemblyCompany("MySpace Community contributors")]\n'
        '[assembly: AssemblyVersion("'+version.split('-')[0]+'.0")]\n'
        '[assembly: AssemblyInformationalVersion("'+version+'")]\n',encoding='utf8')
    compile_cs(tmp,'MakeIcon','Icon.exe')
    run(tmp/'Icon.exe',tmp/'app.ico')
    icon='/win32icon:'+str(tmp/'app.ico')
    compile_cs(tmp,'Launcher','MySpace.exe',icon)
    run(node,'node_modules/esbuild/bin/esbuild','server/main.ts','--target=node24','--platform=node',
        '--bundle','--format=cjs','--legal-comments=inline','--outfile='+str(tmp/'server.cjs'),
        '--metafile='+str(tmp/'bundle.json'))
    # Only platform built-ins may remain external to the desktop executable.
    for output in json.loads((tmp/'bundle.json').read_text(encoding='utf8'))['outputs'].values():
        for dep in output['imports']:
            if dep.get('external') and not dep['path'].startswith('node:'):
                run(node, '-e', "if (!require('node:module').isBuiltin(process.argv[1])) process.exit(1)",dep['path'])


    payload = {
        'MySpace.exe': tmp/'MySpace.exe',
        'runtime/node.exe': node,
        'runtime/server.cjs': tmp/'server.cjs',
        'LICENSE.txt': root/'LICENSE',
        'Node-LICENSE.txt': root/'licenses'/('Node-'+expected+'.txt'),
        'THIRD-PARTY-NOTICES.txt': root/'.local/notices.txt',
        '使用说明.txt': windows/'使用说明.txt',
    }
    for asset in sorted((root/'dist').rglob('*')):
        if asset.is_dir(): continue
        name=asset.relative_to(root).as_posix()
        if not re.fullmatch(r'dist/(?:index\.html|(?:lake|night|sprout)\.svg|assets/[a-zA-Z0-9_.-]+\.(?:css|js|ttf|woff2?))',name):
            raise RuntimeError('Review new build asset: '+name)
        payload[name]=asset
    archive=tmp/(prefix+'.zip')
    installer=tmp/(prefix+'-Setup.exe')
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=7) as z:
        for name,path in payload.items():
            if path.is_symlink() or not path.resolve().is_relative_to(root):
                raise ValueError('Not a local file: '+name)
            z.write(path,name)
    compile_cs(tmp,'Install',installer.name,icon,'/reference:System.IO.Compression.dll',
        '/reference:System.IO.Compression.FileSystem.dll','/resource:'+str(archive)+',package.zip')
    for f in [archive,installer]:
        sha = hashlib.sha256(f.read_bytes()).hexdigest()
        os.replace(f, release/f.name)
        print(f.name,sha)
