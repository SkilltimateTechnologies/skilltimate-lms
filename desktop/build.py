"""Windows build: uv run --with pillow python desktop/build.py. No account data in release."""
from pathlib import Path
import hashlib, os, subprocess, tempfile, urllib.request, zipfile
from PIL import Image,ImageDraw

root=Path(__file__).resolve().parent
sdk='1.0.4402.50'
digest='ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b'
name='Skilltimate Exams.exe'

def compile_host(out, source):
    out.mkdir(parents=True,exist_ok=True)
    cache=Path(os.environ['LOCALAPPDATA'])/'Skilltimate'/'BuildCache'/(sdk+'.nupkg')
    if not cache.exists():
        cache.parent.mkdir(parents=True,exist_ok=True)
        urllib.request.urlretrieve(f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{sdk}/microsoft.web.webview2.{sdk}.nupkg',cache)
    if hashlib.sha256(cache.read_bytes()).hexdigest()!=digest:
        raise ValueError('WebView2 SDK checksum mismatch')
    refs=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']
    with zipfile.ZipFile(cache) as package:
        for item in ['lib/net462/'+ref for ref in refs]+['runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt']:
            (out/Path(item).name).write_bytes(package.read(item))
    icon=Image.new('RGBA',(256,256)); draw=ImageDraw.Draw(icon)
    draw.rounded_rectangle((0,0,255,255),56,fill='#202031')
    draw.rounded_rectangle((56,40,200,216),22,fill='#eae3ff')
    draw.rounded_rectangle((90,28,166,60),13,fill='#96e9c4')
    draw.line([(83,126),(117,160),(176,97)],fill='#222039',width=17,joint='curve')
    icon.save(out/'app.ico')
    csc=Path(os.environ['WINDIR'])/'Microsoft.NET'/'Framework64'/'v4.0.30319'/'csc.exe'
    subprocess.run([str(csc),'/nologo','/target:winexe','/platform:x64','/optimize+','/win32icon:app.ico','/out:'+name,*['/reference:'+ref for ref in refs],str(source)],cwd=out,check=True)
    return [name,*refs,'WebView2Loader.dll','LICENSE.txt','NOTICE.txt']

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        out=Path(folder)
        files=compile_host(out,root/'Exams.cs')
        release=root/'release'/'Skilltimate-Exams.zip'
        release.parent.mkdir(exist_ok=True)
        with zipfile.ZipFile(release,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
            for item in files: archive.write(out/item,item)
        print(release,release.stat().st_size,hashlib.sha256(release.read_bytes()).hexdigest())
