# Live safety test (takes over the screen for a few seconds): kills the guard while the exam desktop
# is showing and checks that the independent watcher brings Windows back and the app is closed.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$guard=Join-Path $root 'guard\SkilltimateGuard.exe'
$log=Join-Path $env:LOCALAPPDATA 'Skilltimate Exams\guard.log'
if(Get-Process SkilltimateGuard -ErrorAction SilentlyContinue){throw 'A guard is already running'}
if(Test-Path $log){Remove-Item $log}
# A closed loopback port: the app shows its status page and never contacts the real LMS.
$env:SKILLTIMATE_ORIGIN='http://127.0.0.1:9'
Start-Process $guard -ArgumentList @('run','--quiet','--max-seconds','30','--',('"'+(Join-Path $root 'node_modules\electron\dist\electron.exe')+'"'),('"'+$root+'"')) -WorkingDirectory $root
$locked=$null
for($i=0;$i -lt 60 -and !$locked;$i++){Start-Sleep -Milliseconds 500; if(Test-Path $log){$locked=Select-String -Path $log -Pattern 'locked input=SkilltimateExam-(\d+)' | Select-Object -First 1}}
if(!$locked){throw 'Exam desktop did not open'}
$id=[int]$locked.Matches[0].Groups[1].Value
Start-Sleep -Seconds 2
$during=(Start-Process $guard -ArgumentList 'status' -Wait -PassThru).ExitCode
Stop-Process -Id $id -Force
$after=-1
for($i=0;$i -lt 40 -and $after -ne 0;$i++){Start-Sleep -Milliseconds 250;$after=(Start-Process $guard -ArgumentList 'status' -Wait -PassThru).ExitCode}
Start-Sleep -Seconds 1
$left=@(Get-Process electron -ErrorAction SilentlyContinue | Where-Object {$_.Path -like "$root*"}).Count
"during=$during after=$after appProcessesLeft=$left restoredInSeconds=$([math]::Round($i*0.25,1))"
if($during -ne 10 -or $after -ne 0 -or $left -ne 0){throw 'Watcher did not restore the desktop'}
'PASS guard killed while locked: Windows desktop restored, exam app closed'