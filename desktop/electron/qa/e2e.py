"""End-to-end check of the exam client against a real LMS build.

Default: a disposable loopback LMS (fresh SQLite, synthetic student, one live fixed exam) and the
client behind its guard on a HIDDEN exam desktop: sign in, start, answer, another app intrudes,
submit, results, Finish & exit. Nothing changes on screen.
  --live                same, on the real screen (about 40 s) with real mouse/keys and blocked-key test
  --setup               hidden: a student with a temporary password sets a new one inside the client first
  --resume              hidden: the app closes mid-exam; reopened, the same attempt and deadline continue
  --soak                hidden: stays on the paper for 80 s, across several secure-mode renewals
  --outage              hidden: the connection drops for 75 s on the paper, then returns
  --signin-race         hidden: a secure-mode renewal is answered after the sign-in (slow network)
  --offline             no server: the status page, Try again and Exit
  --emergency           live (about 5 s), no server: Ctrl+Alt+Shift+Q ends the session
  --production-signin   hidden desktop, the real LMS, stops at the sign-in page; never logs in
Run from desktop/electron in the LMS repository after `npm run build` of the LMS.
"""
import json, os, secrets, socket, sqlite3, subprocess, sys, tempfile, time, urllib.request
from contextlib import closing
from pathlib import Path

here = Path(__file__).resolve().parent.parent
lms = Path(os.environ.get('SKILLTIMATE_LMS') or here.parent.parent)
live, offline, production = '--live' in sys.argv, '--offline' in sys.argv, '--production-signin' in sys.argv
setup, resume, soak = '--setup' in sys.argv, '--resume' in sys.argv, '--soak' in sys.argv
race = '--signin-race' in sys.argv
outage = '--outage' in sys.argv
emergency = '--emergency' in sys.argv
if emergency: live = offline = True
guard = here / 'guard' / 'SkilltimateGuard.exe'
guard_log = Path(os.environ['LOCALAPPDATA']) / 'Skilltimate Exams' / 'guard.log'
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0)); inner = sock.getsockname()[1]
url = f'http://127.0.0.1:{port}'
ok = False
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    folder = Path(folder)
    env = dict(os.environ, SKILLTIMATE_QA_DIR=str(folder), SKILLTIMATE_QA_LIVE='1' if live else '0',
               SKILLTIMATE_QA_MODE='emergency' if emergency else 'offline' if offline else 'signin' if production else 'full',
               SKILLTIMATE_QA_INTRUDER='0' if offline or production else '1')
    env.pop('SKILLTIMATE_ORIGIN', None)
    server = None
    if not production:
        env['SKILLTIMATE_ORIGIN'] = url
    if not production and not offline:
        fn = folder / 'exam.db'
        password = secrets.token_urlsafe(24)
        env['SKILLTIMATE_QA_PW'] = password
        if setup: env['SKILLTIMATE_QA_PW2'] = secrets.token_urlsafe(24)
        if soak: env['SKILLTIMATE_QA_SOAK'] = '80'
        if outage: env['SKILLTIMATE_QA_OUTAGE'] = '75'
        with closing(sqlite3.connect(fn)) as db:
            for f in sorted((lms / 'drizzle').glob('*.sql')):
                db.executescript(f.read_text(encoding='utf-8'))
            digest = subprocess.check_output(['node', '-e', "require('better-auth/crypto').hashPassword(require('fs').readFileSync(0,'utf8')).then(x=>process.stdout.write(x))"], input=password, text=True, cwd=lms)
            db.execute("insert into user(id,name,email,role,created_at,updated_at) values('student','Ananya Rao','student@example.invalid','student',1,1)")
            db.execute("insert into account(id,account_id,user_id,provider_id,password,created_at,updated_at) values('student','student','student','credential',?,1,1)", (digest,))
            if not setup: db.execute("insert into student_password_setup(user_id,completed_at) values('student',1)")
            db.execute("insert into batches(id,name,created_at) values('d','CSE - D (III-II)',1)")
            db.execute("insert into batch_members(id,batch_id,user_id,created_at) values('s','d','student',1)")
            db.execute("insert into courses (id,slug,title,cert_code,status,access_mode,created_at) values('c','c','Locked lab','TST','published','invite',1)")
            db.execute("insert into question_pools(id,title,domain_code,cert_code,created_at) values('p','Example','A','TST',1)")
            for qid, stem, choices, correct in [('q', 'Which Python function returns the number of items in a list?', ['size()', 'len()', 'count()', 'sum()'], 'b'), ('q2', 'Which chart is best for showing how attendance changes over time?', ['Pie chart', 'Histogram', 'Line chart', 'Scatter plot'], 'c')]:
                db.execute("insert into questions(id,pool_id,type,stem_md,options,answer,status,created_at) values(?,'p','single_choice',?,?,?,'live',1)", (qid, stem, json.dumps({'choices': [{'id': k, 'text': v} for k, v in zip('abcd', choices)]}), json.dumps({'choice': correct})))
            now = int(time.time() * 1000)
            db.execute("insert into exams(id,course_id,title,mode,status,cert_code,blueprint,audience,batch_id,duration_minutes,shuffle_questions,starts_at,ends_at,created_at) values('mock','c','Python, Data Analysis & AI · Sample','simulation','published','TST',?,'batch','d',60,0,?,?,1)", (json.dumps([{'poolId': 'p', 'count': 2, 'questionIds': ['q', 'q2']}]), now - 30000, now + 3600000))
            db.commit()
        senv = dict(os.environ, ZAVUDEV_API_KEY='', ZAVU_EMAIL_SENDER_ID='', ZAVU_EMAIL_FROM='', LMS_EMAIL_SETUP='off', LMS_EXAM_SWEEP='off', LMS_REPORT_EMAIL='off',
                    DATABASE_URL='file:' + fn.as_posix(), TURSO_AUTH_TOKEN='', BETTER_AUTH_URL=url, BETTER_AUTH_SECRET=secrets.token_hex(36))
        assert senv['DATABASE_URL'].startswith('file:') and 'exam.db' in senv['DATABASE_URL'] and not senv['TURSO_AUTH_TOKEN'] and senv['BETTER_AUTH_URL'] == url
        server = subprocess.Popen(['node', 'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', str(inner if race else port)], env=senv, cwd=lms, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if race:
            env['SKILLTIMATE_QA_RACE'] = '1'
            proxy_log = open(folder / 'proxy.log', 'w')
            proxy = subprocess.Popen(['node', str(here / 'qa' / 'race-proxy.cjs'), str(port), str(inner)], stdout=proxy_log, stderr=subprocess.STDOUT)
        for _ in range(80):
            try:
                if urllib.request.urlopen(url + '/', timeout=2).status == 200: break
            except OSError: time.sleep(.25)
        else: raise SystemExit('LMS test server did not start')
    try:
        flags = ['--selftest'] if live else ['--no-switch']
        log = folder / 'e2e.log'
        def client(extra):
            run = subprocess.Popen([str(guard), 'run', *flags, '--quiet', '--max-seconds', '240', '--', str(here / 'node_modules' / 'electron' / 'dist' / 'electron.exe'), 'qa/e2e.cjs'], cwd=here, env=dict(env, **extra))
            sent = False
            while run.poll() is None:
                time.sleep(.3)
                if not sent and log.exists() and 'WAITING intruder' in log.read_text(encoding='utf-8'):
                    sent = True
                    out = subprocess.run(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(here / 'qa' / 'intruder.ps1')], capture_output=True, text=True)
                    print('INTRUDER', (out.stdout + out.stderr).strip().splitlines()[-1])
            return run
        first_deadline = None
        if resume:
            run = client({'SKILLTIMATE_QA_MODE': 'leave', 'SKILLTIMATE_QA_INTRUDER': '0'})
            assert run.returncode == 0 and (folder / 'attempt.txt').exists(), 'first half failed: ' + (log.read_text(encoding='utf-8') if log.exists() else '')
            with closing(sqlite3.connect(fn)) as db:
                first_deadline = db.execute('select deadline_at from exam_attempts').fetchall()
            run = client({'SKILLTIMATE_QA_ATTEMPT': (folder / 'attempt.txt').read_text()})
        else:
            run = client({})
        text = log.read_text(encoding='utf-8') if log.exists() else ''
        glog = guard_log.read_text()
        print(text); print(glog)
        status = subprocess.run([str(guard), 'status']).returncode
        ok = run.returncode == 0 and status == 0 and 'FAIL' not in text and 'PAGE ERROR' not in text
        if emergency: ok = ok and 'emergency exit' in glog and 'restore True' in glog
        elif offline: ok = ok and 'PASS no connection' in text
        elif production: ok = ok and 'PASS other sites cannot' in text
        else:
            with closing(sqlite3.connect(fn)) as db:
                attempts = db.execute('select status,(select count(*) from attempt_responses r where r.attempt_id=a.id and r.response is not null) from exam_attempts a').fetchall()
                sessions = db.execute("select count(*) from session where user_id='student'").fetchone()[0]
                tables = [t for (t,) in db.execute("select name from sqlite_master where type='table' and name like '%activ%'")]
                activity = {t: db.execute(f'select * from {t}').fetchall() for t in tables}
            print('DATABASE attempts', attempts, 'sessions left', sessions, 'activity', json.dumps(activity)[:700])
            ok = ok and attempts == [('submitted', 2)] and sessions == (1 if resume else 0) and 'away' in json.dumps(activity) and 'PASS results list' in text
            if resume:
                with closing(sqlite3.connect(fn)) as db:
                    same = db.execute('select deadline_at from exam_attempts').fetchall() == first_deadline
                print('RESUME same single attempt and deadline:', same); ok = ok and same and 'PASS reopened the same attempt' in text
            if setup: ok = ok and 'PASS first password set' in text
            if soak: ok = ok and 'PASS paper still open after' in text
            if outage: ok = ok and 'PASS connection lost for' in text
            if race:
                proxy.terminate(); proxy.wait(timeout=10); proxy_log.close()
                held = (folder / 'proxy.log').read_text(); print('PROXY', held.strip().replace('\n', ' | '))
                # Fixed behaviour: the sign-in waits for the renewal, so the proxy gives up holding it.
                ok = ok and 'released by timeout' in held and 'renewals waiting 0' in held
            if live: ok = ok and 'selftest input=SkilltimateExam-' in glog and 'blocked=2' in glog and 'restore True' in glog
        if live and (folder / 'screen-exam.png').exists():
            keep = Path(tempfile.gettempdir()) / 'skilltimate-screen-exam.png'
            keep.write_bytes((folder / 'screen-exam.png').read_bytes()); print('SCREEN PHOTO', keep)
        if (folder / 'result.png').exists():
            keep = Path(tempfile.gettempdir()) / 'skilltimate-result.png'
            keep.write_bytes((folder / 'result.png').read_bytes()); print('RESULT SCREENSHOT', keep)
        if (folder / 'fail.png').exists():
            keep = Path(tempfile.gettempdir()) / 'skilltimate-e2e-fail.png'
            keep.write_bytes((folder / 'fail.png').read_bytes()); print('FAIL SCREENSHOT', keep)
        print('guard exit', run.returncode, 'desktop status after', status)
    finally:
        if server:
            server.terminate(); server.wait(timeout=10)
print('E2E PASS' if ok else 'E2E FAIL')
sys.exit(0 if ok else 1)