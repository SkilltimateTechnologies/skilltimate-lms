// Compiles the guard with the C# compiler that ships with every Windows 10/11 (.NET Framework 4).
const {execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const csc=path.join(process.env.WINDIR||'C:/Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
if(!fs.existsSync(csc))throw Error('csc.exe not found: '+csc);
const here=__dirname,out=path.join(here,'SkilltimateGuard.exe');
execFileSync(csc,['/nologo','/target:winexe','/platform:anycpu','/optimize+','/warnaserror+','/win32manifest:'+path.join(here,'app.manifest'),'/win32icon:'+path.join(here,'..','ui','icon.ico'),'/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/out:'+out,path.join(here,'Guard.cs')],{stdio:'inherit'});
console.log('guard',fs.statSync(out).size,'bytes');
