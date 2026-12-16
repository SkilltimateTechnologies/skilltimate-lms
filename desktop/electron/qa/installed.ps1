param([switch]$Live)
# Checks the Skilltimate Exams installation on this PC against the build in dist/.
# -Live also opens it through its shortcut: the screen switches to the exam desktop and the REAL
# LMS sign-in page for a few seconds (no login), then the app is ended and Windows must come back.
$ErrorActionPreference='Stop'
$name='Skilltimate Exams'
$dir=Join-Path $env:LOCALAPPDATA 'Programs\skilltimate-exams'
$exe=Join-Path $dir "$name.exe"; $guard=Join-Path $dir 'resources\guard\SkilltimateGuard.exe'
$log=Join-Path $env:LOCALAPPDATA "$name\guard.log"
$reg=Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* -ErrorAction SilentlyContinue | Where-Object {$_.DisplayName -match "^$name \d"}
if(!$reg -or !(Test-Path $exe) -or !(Test-Path $guard)){throw 'Skilltimate Exams with its guard is not installed'}
$w=New-Object -ComObject WScript.Shell
$desk=Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
foreach($link in @($desk,(Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk"))) { if(!(Test-Path $link) -or $w.CreateShortcut($link).TargetPath -ne $exe){ throw "Shortcut mismatch: $link" } }
if ((Get-FileHash $exe).Hash -ne (Get-FileHash "dist\win-unpacked\$name.exe").Hash){throw 'Installed binary mismatch'}
if ((Get-FileHash "$dir\resources\app.asar").Hash -ne (Get-FileHash 'dist\win-unpacked\resources\app.asar').Hash){throw 'Installed app archive mismatch'}
if ((Get-FileHash $guard).Hash -ne (Get-FileHash 'guard\SkilltimateGuard.exe').Hash){throw 'Installed guard mismatch'}
Write-Output ("PASS installed $($reg.DisplayName): shortcuts, app, archive and guard match this build")
if(!$Live){return}
$status={(Start-Process $guard -ArgumentList 'status' -Wait -PassThru).ExitCode}
if(Get-Process -Name $name,'SkilltimateGuard' -ErrorAction SilentlyContinue){throw 'Already running'}
if((& $status) -ne 0){throw 'Not on the normal desktop before the test'}
if(Test-Path $log){Remove-Item $log}
Start-Process -FilePath $desk
$seen={param($pattern) (Test-Path $log) -and [bool](Select-String -Path $log -Pattern $pattern -Quiet)}
try {
 for($i=0;$i -lt 120 -and !((& $seen 'note page ') -or (& $seen ' end exit'));$i++){ Start-Sleep -Milliseconds 500 }
 Start-Sleep -Seconds 2
 $during=& $status
 $note=Select-String -Path $log -Pattern 'note app (\S+) .* fills=(\w+)' | Select-Object -First 1
 $page=Select-String -Path $log -Pattern 'note page (\S+)' | Select-Object -First 1
 Write-Output ("locked status=$during (10 = exam desktop) | " + $(if($note){$note.Line.Substring($note.Line.IndexOf('note app'))}else{'no app note'}) + ' | ' + $(if($page){$page.Line.Substring($page.Line.IndexOf('note page'))}else{'LMS page not reached'}))
 if($during -ne 10 -or !$note -or $note.Matches[0].Groups[2].Value -ne 'true'){throw 'Installed app did not lock and cover the screen'}
 if(!$page){throw 'Installed app did not reach the LMS'}
 Write-Output 'PASS installed app: exam desktop, full screen, live LMS page loaded'
} finally {
 # End the app; its guard then returns the screen to Windows and reports the forced close.
 Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe} | Stop-Process -Force
 for($i=0;$i -lt 40 -and (& $status) -ne 0;$i++){Start-Sleep -Milliseconds 250}
}
if((& $status) -ne 0 -or !(& $seen 'restore True input=')){throw 'Desktop was not restored by the guard'}
# The guard is now only showing its "closed unexpectedly" message for the forced close above.
Get-Process SkilltimateGuard -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $guard} | Stop-Process -Force
Write-Output 'PASS app ended, guard returned to the normal desktop'
