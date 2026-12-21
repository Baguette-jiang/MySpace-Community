"""Build the community APK without installing a system SDK, Gradle, or signing plugins."""
import json, os, shutil, subprocess, tempfile, secrets, hashlib, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tools = Path(os.environ.get('MYSPACE_ANDROID_TOOLS',root / '.local' / 'mobile-tools')).resolve()
(root / '.local').mkdir(exist_ok=True)
mobile = root / 'android'
keys = root / '.local' / 'community-signing'
release = root / 'release'
release.mkdir(exist_ok=True)
version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
if f'android:versionName="{version}"' not in (mobile/'AndroidManifest.xml').read_text(encoding='utf8'):
    raise ValueError('Android version does not match package.json')
output = release / f'MySpace-Community-{version}-android.apk'

def digest(file):
    with open(file,'rb') as source:
        h = hashlib.sha256()
        while block := source.read(1024 * 1024):
            h.update(block)
        return h.hexdigest()

def checked(path, sha):
    if not path.is_file() or digest(path) != sha:
        raise ValueError('Missing tool or incorrect SHA256: ' + path.name)
    return path

android = checked(tools / 'android-35.jar', 'aec874bb691a604a64b93c907b65c26bcc1311050e09413cf050bc5bd9e68488')
r8 = checked(tools / 'r8.jar','58366f77067207c39a17d469de7b05701d2877212a9c55201bcb0af43e59e903')
signer = checked(tools / 'apksig.jar','c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89')
aaptjar = checked(tools / 'aapt2.jar','9406af8e4742da01e4ce65773e23bda40ed5f599917b38cacc261c9ba0952331')
aapt = tools / 'aapt2.exe'
if not aapt.is_file() or aapt.read_bytes()!=zipfile.ZipFile(aaptjar).read('aapt2.exe'):
    raise ValueError('aapt2.exe does not match the pinned archive')
jdk = Path(os.environ.get('MYSPACE_JDK', tools / 'jdk17.0.21_1')) / 'bin'
if not (root/'dist/index.html').is_file():
    raise RuntimeError('Run npm run build first')
keys.mkdir(exist_ok=True)
alias = 'myspace-community'
store = keys / 'local.p12'
pwd = keys / 'password.txt'

def run(*args, env=None):
    subprocess.run([str(a) for a in args], cwd=root, check=True, env=env)

with tempfile.TemporaryDirectory(dir=root / '.local',prefix='apk-') as tmp:
    tmp = Path(tmp)
    classes = tmp / 'classes'
    classes.mkdir()
    java = jdk/'java.exe'
    javac = jdk/'javac.exe'
    run(aapt,'compile','--dir',mobile/'res','-o',tmp/'res.zip')
    unsigned = tmp/'unsigned.apk'
    generated = tmp / 'generated'
    generated.mkdir()
    run(aapt,'link','-I',android,'--manifest',mobile/'AndroidManifest.xml','--java',generated,'-o',unsigned,tmp/'res.zip')
    run(javac,'--release','8','-encoding','UTF-8','-cp',android,'-d',classes,*sorted((mobile/'src').glob('*.java')),*sorted(generated.rglob('*.java')))
    run(java,'-cp',r8,'com.android.tools.r8.D8','--release','--min-api','26','--lib',android,'--output',tmp,*sorted(classes.rglob('*.class')))
    assets = [p for p in sorted((root/'dist').rglob('*')) if p.is_file()]
    with zipfile.ZipFile(unsigned,'a',compression=zipfile.ZIP_DEFLATED) as z:
        for asset in assets:
            z.write(asset, 'assets/' + asset.relative_to(root/'dist').as_posix())
        z.write(tmp/'classes.dex','classes.dex')
        if not {'AndroidManifest.xml','resources.arsc','classes.dex','assets/index.html'}.issubset(z.namelist()):
            raise ValueError('Missing package content')
    run(javac,'-encoding','UTF-8','-cp',signer,'-d',tmp,mobile/'Sign.java')
    if store.exists()!=pwd.exists():
        raise ValueError('Restore the original signing key and its password before building')
    password = pwd.read_text().strip() if pwd.exists() else secrets.token_hex(32)
    env = dict(os.environ, MYSPACE_SIGN_PASSWORD=password)
    if not store.exists():
        run(jdk/'keytool.exe','-genkeypair','-alias',alias,'-keyalg','RSA','-keysize','3072','-validity','12000','-keystore',tmp/'local.p12','-storetype','PKCS12','-storepass:env','MYSPACE_SIGN_PASSWORD','-dname','CN=MySpace Community',env=env)
        with pwd.open('x',encoding='ascii') as f: f.write(password)
        shutil.copyfile(tmp/'local.p12',store)
    signed = tmp/'signed.apk'
    run(java,'-cp',os.pathsep.join([str(tmp),str(signer)]),'Sign',store,unsigned,signed,alias,env=env)
    run(aapt,'dump','badging',signed)
    with zipfile.ZipFile(signed) as z:
        for asset in assets:
            if z.read('assets/' + asset.relative_to(root/'dist').as_posix()) != asset.read_bytes():
                raise ValueError('Stale Android asset')
        res = z.getinfo('resources.arsc')
        with signed.open('rb') as f:
            f.seek(res.header_offset + 26)
            start = res.header_offset + 30 + int.from_bytes(f.read(2),'little') + int.from_bytes(f.read(2),'little')
        if start%4 or res.compress_type!=zipfile.ZIP_STORED or z.testzip():
            raise ValueError('Bad APK alignment or CRC')
    os.replace(signed,output)
    output.with_suffix('.apk.sha256').write_text(digest(output)+'  '+output.name+'\n',encoding='ascii')
    print('APK:',output)
    print('SHA256:',digest(output))
