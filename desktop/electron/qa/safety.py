"""Safety nets of the guard, on a hidden desktop (nothing changes on screen): each stand-in app misbehaves
and the guard must end the session by itself, close the stand-in and leave the normal desktop showing."""
import os, subprocess, sys, time
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
guard = os.path.join(root, 'guard', 'SkilltimateGuard.exe')
log = os.path.join(os.environ['LOCALAPPDATA'], 'Skilltimate Exams', 'guard.log')
ps = os.path.join(os.environ['WINDIR'], 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
fake = [ps, '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(root, 'qa', 'fake-app.ps1')]
ok = True
def case(name, mode, want_exit, want_log, low, high):
    global ok
    start = time.time()
    code = subprocess.run([guard, 'run', '--no-switch', '--quiet', '--max-seconds', '90', '--', *fake, mode], cwd=root).returncode
    took = time.time() - start
    text = open(log).read()
    time.sleep(1)
    left = subprocess.run([ps, '-NoProfile', '-Command', "@(Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object {$_.CommandLine -match 'fake-app[.]ps1'}).Count"], capture_output=True, text=True).stdout.strip()
    status = subprocess.run([guard, 'status']).returncode
    good = code == want_exit and want_log in text and low <= took <= high and left == '0' and status == 0
    ok = ok and good
    print('PASS' if good else 'FAIL', name, 'exit=%d seconds=%.0f standInLeft=%s desktop=%d log=%r' % (code, took, left, status, [l for l in text.splitlines() if want_log in l][:1]), flush=True)
case('app exits before the exam room opens', 'early-exit', 3, 'closed before the exam room opened', 0, 10)
case('app stops responding for 30 s', 'hang', 0, 'app stopped responding', 28, 45)
case('app never opens within 45 s', 'never-connect', 3, 'did not open in time', 43, 60)
first = subprocess.Popen([guard, 'run', '--no-switch', '--quiet', '--max-seconds', '20', '--', *fake, 'hang'], cwd=root)
time.sleep(3)
start = time.time()
second = subprocess.run([guard, 'run', '--no-switch', '--quiet', '--', ps, '-NoProfile', '-Command', 'exit 0'], cwd=root).returncode
good = second == 0 and time.time() - start < 3 and first.poll() is None
ok = ok and good
print('PASS' if good else 'FAIL', 'second launch while one is running does nothing', 'exit=%d firstStillRunning=%s' % (second, first.poll() is None), flush=True)
first.wait()
sys.exit(0 if ok else 1)