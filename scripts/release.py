"""Build the public ZIP using a strict list of reviewed, reproducible inputs."""
import hashlib
import os
from pathlib import Path
import plistlib
import re
import stat
import zipfile
from build_web import ROOT, render

def require(condition, msg):
    if not condition:
        raise SystemExit(msg)

def check(name, data):
    for marker in [b'SQLite format 3\x00', b'/Users/', b'/home/runner/', b'/workspace/',
                   b'libfile_', b'TEST-PAY',
                   '虚构测试咖啡馆'.encode(), '私人包'.encode(), b'PRIVATE_SALT=']:
        require(marker not in data, 'Unexpected local content: '+name)
    require(not re.search(rb'\b(?:sk-(?:proj-)?|ghp_|github_pat_)[a-zA-Z0-9_-]{24,}',data), 'Credential-like text: '+name)
    require(not re.search(rb'["\x27]adds["\x27]\s*:\s*\[\s*\[',data), 'Embedded ledger: '+name)

def package():
    out=ROOT/'dist'
    page=out/'Year-by-Year.html'
    html=render()
    require(not page.is_symlink() and page.read_bytes()==html, 'Build the offline page first')
    require(b'limit:100000,adds:[],rules:[],changes:{},refundLinks:{}' in html and
            b'origins:{},list:[]' in html and b'ledger(null,' not in html, 'Expected an empty ledger')
    root=out/'岁余.app'/'Contents'
    app=root.parent
    require(not app.is_symlink() and not any(p.is_symlink() for p in app.rglob('*')), 'Unexpected link')
    expected={'Info.plist':ROOT/'macOS/Info.plist','Resources/web/index.html':page}
    for name in ['LICENSE','THIRD_PARTY_NOTICES.md']:
        expected['Resources/'+name]=ROOT/name
    for name in ['YY.icns','YY.svg','YY-A.png','YY-B.png','YY-C.png','YY-D.png']:
        expected['Resources/'+name]=ROOT/'macOS'/name
    for name in ['codex_review.py','yy_ledger.py','verify_ledger.py']:
        expected['Resources/'+name]=ROOT/'bridge'/name
    for key,source in expected.items():
        require(not source.is_symlink() and (root/key).read_bytes()==source.read_bytes(),'Bundle differs from source: '+key)
    names=set(expected)|{'MacOS/YearByYear','_CodeSignature/CodeResources'}
    require({p.relative_to(app).as_posix() for p in app.rglob('*') if p.is_file()}==
            {'Contents/'+key for key in names}, 'Unexpected or missing bundle files')
    meta=plistlib.loads((root/'Info.plist').read_bytes())
    require(meta['CFBundleIdentifier']=='app.yearbyyear.open' and meta['CFBundleShortVersionString']=='1.4.0','Unexpected app identity')
    exe=root/'MacOS/YearByYear'
    require(os.access(exe,os.X_OK) and b'YearByYearOpen' in exe.read_bytes(), 'Wrong executable or profile')
    target=out/'Year-by-Year-macOS-Universal.zip'
    with zipfile.ZipFile(target,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for key in sorted(names):
            data=(root/key).read_bytes()
            check(key,data)
            zi=zipfile.ZipInfo('岁余.app/Contents/'+key)
            zi.create_system=3
            zi.external_attr=(stat.S_IFREG|(0o755 if key=='MacOS/YearByYear' else 0o644))<<16
            z.writestr(zi,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    with zipfile.ZipFile(target) as z:
        require(z.testzip() is None and len(z.infolist())==len(names), 'Bad archive')
        for key in names:
            require(z.read('岁余.app/Contents/'+key)==(root/key).read_bytes(), 'Invalid contents: '+key)
    sums=''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+f.name+'\n' for f in (target,page))
    (out/'SHA256SUMS.txt').write_bytes(sums.encode())
    print('Verified public bundle,',len(names),'files')
    print(sums)

if __name__=='__main__':
    package()
