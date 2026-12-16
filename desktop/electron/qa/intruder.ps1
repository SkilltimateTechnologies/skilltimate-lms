# QA only (never packaged): opens Character Map on the running guard's exam desktop to prove the guard
# reports and closes other apps there. Needs a guard started from this project.
$ErrorActionPreference='Stop'
$guard=Get-CimInstance Win32_Process -Filter "Name='SkilltimateGuard.exe'" | Where-Object {$_.CommandLine -match ' run '} | Select-Object -First 1
if(!$guard){throw 'No running guard'}
Add-Type @"
using System;using System.Runtime.InteropServices;
public static class DeskStart{
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct SI{public int cb;public string r;public string desktop;public string t;public int a,b,c,d,e,f,g,flags;public short show,r2;public IntPtr p,i,o,x;}
 [StructLayout(LayoutKind.Sequential)] public struct PI{public IntPtr hp,ht;public int pid,tid;}
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool CreateProcessW(string app,System.Text.StringBuilder cmd,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref SI si,out PI pi);
 public static int Run(string desktop,string exe){SI si=new SI();si.cb=Marshal.SizeOf(typeof(SI));si.desktop=desktop;PI pi;if(!CreateProcessW(null,new System.Text.StringBuilder(exe),IntPtr.Zero,IntPtr.Zero,false,0,IntPtr.Zero,null,ref si,out pi))return -Marshal.GetLastWin32Error();return pi.pid;}
}
"@
$id=[DeskStart]::Run("WinSta0\SkilltimateExam-$($guard.ProcessId)","$env:WINDIR\System32\charmap.exe")
if($id -le 0){throw "Could not start the test app ($id)"}
Start-Sleep -Seconds 4
"intruder pid=$id stillRunning=$([bool](Get-Process -Id $id -ErrorAction SilentlyContinue))"
