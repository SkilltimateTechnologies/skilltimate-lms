"""End-to-end check of the Mac exam client against a real LMS build.

It takes over the real screen of this Mac in kiosk mode for about a minute, so it is meant for a
build machine (the GitHub Actions workflow), not for a desk someone is working at.

Default: a disposable loopback LMS (fresh SQLite, synthetic student, one live fixed exam): sign in,
start, answer, another app is opened, submit, results, Finish & exit.
  --resume              the app closes mid-exam; reopened, the same attempt and deadline continue
  --offline             no server: the status page, Try again and Exit
  --emergency           no server: Control+Option+Shift+Q closes the app
  --screens             pretends a second display is attached: the exam must not open
  --production-signin   the real LMS, stops at the sign-in page; never logs in
Run from the client folder. SKILLTIMATE_LMS points at a built LMS tree; pictures go to SKILLTIMATE_QA_OUT.
"""
import json, os, secrets, socket, sqlite3, subprocess, sys, tempfile, time, urllib.request
from contextlib import closing
from pathlib import Path

here = Path(__file__).resolve().parent.parent
lms = Path(os.environ.get('SKILLTIMATE_LMS') or here.parent.parent)
out = Path(os.environ.get('SKILLTIMATE_QA_OUT') or tempfile.gettempdir())
emergency = '--emergency' in sys.argv
offline, production = '--offline' in sys.argv or emergency, '--production-signin' in sys.argv
screens, resume, setup = '--screens' in sys.argv, '--resume' in sys.argv, False
name = next((a[2:] for a in sys.argv[1:] if a.startswith('--')), 'full')
electron = here / 'node_modules' / 'electron' / 'dist' / 'Electron.app' / 'Contents' / 'MacOS' / 'Electron'
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
url = f'http://127.0.0.1:{port}'
ok = False

def front():
    try:
        asn = subprocess.run(['lsappinfo', 'front'], capture_output=True, text=True, timeout=10).stdout.strip()
        return subprocess.run(['lsappinfo', 'info', '-only', 'name', asn], capture_output=True, text=True, timeout=10).stdout.strip() or asn
    except Exception as error: return 'unknown: ' + str(error)[:60]

with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    env = dict(os.environ, SKILLTIMATE_QA_DIR=str(folder),
               SKILLTIMATE_QA_MODE='emergency' if emergency else 'screens' if screens else 'offline' if offline else 'signin' if production else 'full',
               SKILLTIMATE_QA_INTRUDER='0' if offline or production or screens or resume else '1')
    for key in ('SKILLTIMATE_ORIGIN', 'SKILLTIMATE_QA_SCREENS'): env.pop(key, None)
    if screens: env['SKILLTIMATE_QA_SCREENS'] = '2'
    server = None
    if not production:
        env['SKILLTIMATE_ORIGIN'] = url
    if not production and not offline and not screens:
        fn = folder / 'exam.db'
        password = secrets.token_urlsafe(24)
        env['SKILLTIMATE_QA_PW'] = password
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
        senv = dict(os.environ, ZAVUDEV_API_KEY='', ZAVU_EMAIL_SENDER_ID='', ZAVU_EMAIL_FROM='', LMS_EMAIL_SETUP='off', LMS_EXAM_SWEEP='off', LMS_REPORT_EMAIL='off', LMS_EXAM_WEB='off',
                    DATABASE_URL='file:' + fn.as_posix(), TURSO_AUTH_TOKEN='', BETTER_AUTH_URL=url, BETTER_AUTH_SECRET=secrets.token_hex(36))
        assert senv['DATABASE_URL'].startswith('file:') and 'exam.db' in senv['DATABASE_URL'] and not senv['TURSO_AUTH_TOKEN'] and senv['BETTER_AUTH_URL'] == url
        server = subprocess.Popen(['node', 'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', str(port)], env=senv, cwd=lms, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(120):
            try:
                if urllib.request.urlopen(url + '/', timeout=2).status == 200: break
            except OSError: time.sleep(.25)
        else: raise SystemExit('LMS test server did not start')
    try:
        log = folder / 'e2e.log'
        def client(extra):
            # Chromium's own chatter goes to a file, not into the report.
            run = subprocess.Popen([str(electron), 'qa/e2e.cjs'], cwd=here, env=dict(env, **extra), stderr=open(out / f'{name}-app-stderr.log', 'ab'))
            started, done = time.time(), set()
            while run.poll() is None:
                time.sleep(.3)
                text = log.read_text(encoding='utf-8') if log.exists() else ''
                if 'WAITING intruder' in text and 'intruder' not in done:
                    done.add('intruder')
                    opened = subprocess.run(['open', '-a', 'TextEdit'], capture_output=True, text=True)
                    time.sleep(2.5); print('INTRUDER TextEdit opened, exit', opened.returncode, '| in front 2.5 s later:', front())
                for label in ('protected', 'open'):
                    if 'SHOOT ' + label in text and label not in done:
                        done.add(label); time.sleep(1)
                        shot = subprocess.run(['screencapture', '-x', str(out / f'{name}-real-screen-{label}.png')], capture_output=True, text=True)
                        print('REAL SCREEN photo', label, 'exit', shot.returncode, shot.stderr.strip()[:120], '| in front:', front())
                if time.time() - started > 150:
                    run.kill(); run.wait(); print('KILLED after 150 s')
            subprocess.run(['pkill', '-x', 'TextEdit'], capture_output=True)
            return run
        first_deadline = None
        if resume:
            run = client({'SKILLTIMATE_QA_MODE': 'leave'})
            assert run.returncode == 0 and (folder / 'attempt.txt').exists(), 'first half failed: ' + (log.read_text(encoding='utf-8') if log.exists() else '')
            with closing(sqlite3.connect(fn)) as db:
                first_deadline = db.execute('select deadline_at from exam_attempts').fetchall()
            run = client({'SKILLTIMATE_QA_ATTEMPT': (folder / 'attempt.txt').read_text()})
        else:
            run = client({})
        text = log.read_text(encoding='utf-8') if log.exists() else ''
        print(text)
        ok = run.returncode == 0 and 'FAIL' not in text and 'PAGE ERROR' not in text
        if emergency: ok = run.returncode == 0 and 'SENT Control' in text and 'FAIL' not in text
        elif offline: ok = ok and 'PASS no connection' in text
        elif screens: ok = ok and 'PASS a second display' in text
        elif production: ok = ok and 'PASS other sites cannot' in text
        else:
            with closing(sqlite3.connect(fn)) as db:
                attempts = db.execute('select status,(select count(*) from attempt_responses r where r.attempt_id=a.id and r.response is not null) from exam_attempts a').fetchall()
                sessions = db.execute("select count(*) from session where user_id='student'").fetchone()[0]
                tables = [t for (t,) in db.execute("select name from sqlite_master where type='table' and name like '%activ%'")]
                activity = {t: db.execute(f'select * from {t}').fetchall() for t in tables}
            print('DATABASE attempts', attempts, 'sessions left', sessions, 'activity', json.dumps(activity)[:700])
            ok = ok and attempts == [('submitted', 2)] and sessions == (1 if resume else 0) and 'PASS results list' in text
            if resume:
                with closing(sqlite3.connect(fn)) as db:
                    same = db.execute('select deadline_at from exam_attempts').fetchall() == first_deadline
                print('RESUME same single attempt and deadline:', same); ok = ok and same and 'PASS reopened the same attempt' in text
            else:
                # Either the paper was hidden and the leave recorded, or nothing could take the keyboard at all.
                lost = 'paper hidden, then back by itself' in text
                ok = ok and (('away' in json.dumps(activity)) if lost else 'INFO focus could not be taken away' in text)
        for picture in ('result.png', 'fail.png'):
            if (folder / picture).exists():
                (out / f'{name}-{picture}').write_bytes((folder / picture).read_bytes()); print('PICTURE', f'{name}-{picture}')
        print('app exit', run.returncode)
    finally:
        if server:
            server.terminate(); server.wait(timeout=10)
print('E2E PASS' if ok else 'E2E FAIL')
sys.exit(0 if ok else 1)
