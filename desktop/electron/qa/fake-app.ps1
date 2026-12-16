# QA stand-in for the exam app: talks to the guard's pipe, then misbehaves on purpose.
param([string]$Mode)
if($Mode -eq 'never-connect'){Start-Sleep 120;exit}
if($Mode -eq 'early-exit'){exit 7}
$pipe=New-Object System.IO.Pipes.NamedPipeClientStream('.',$env:SKILLTIMATE_GUARD,[System.IO.Pipes.PipeDirection]::InOut)
$pipe.Connect(5000)
$w=New-Object System.IO.StreamWriter($pipe);$w.AutoFlush=$true;$w.WriteLine('ready')
if($Mode -eq 'hang'){Start-Sleep 120}
