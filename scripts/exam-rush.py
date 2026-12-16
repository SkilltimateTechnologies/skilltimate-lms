"""Whole-class rush against a disposable local LMS build (never the live site).

Creates a fresh SQLite database with N synthetic students in one batch and one live fixed exam of 45
questions, starts `next start` on loopback, runs exam-rush.mjs and then checks the database.
Usage: python exam-rush.py <lms dir with a production build> [students=200] [first-time=50] [thinkMs=400]
"""
import json, os, secrets, socket, sqlite3, subprocess, sys, tempfile, time, urllib.request
from contextlib import closing
from pathlib import Path

lms = Path(sys.argv[1]).resolve()
n = int(sys.argv[2]) if len(sys.argv) > 2 else 200
first = int(sys.argv[3]) if len(sys.argv) > 3 else 50
think = sys.argv[4] if len(sys.argv) > 4 else '400'
here = Path(__file__).resolve().parent
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
url = f'http://127.0.0.1:{port}'
ok = False
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    fn = Path(folder) / 'rush.db'
    password = secrets.token_urlsafe(18)
    with closing(sqlite3.connect(fn)) as db:
        for f in sorted((lms / 'drizzle').glob('*.sql')):
            db.executescript(f.read_text(encoding='utf-8'))
        digest = subprocess.check_output(['node', '-e', "require('better-auth/crypto').hashPassword(require('fs').readFileSync(0,'utf8')).then(x=>process.stdout.write(x))"], input=password, text=True, cwd=lms)
        db.execute("insert into batches(id,name,created_at) values('d','CSE - D (III-II)',1)")
        for i in range(n):
            db.execute("insert into user(id,name,email,role,created_at,updated_at) values(?,?,?,'student',1,1)", (f'u{i}', f'Student {i}', f's{i}@example.invalid'))
            db.execute("insert into account(id,account_id,user_id,provider_id,password,created_at,updated_at) values(?,?,?,'credential',?,1,1)", (f'a{i}', f'u{i}', f'u{i}', digest))
            if i >= first: db.execute("insert into student_password_setup(user_id,completed_at) values(?,1)", (f'u{i}',))
            db.execute("insert into batch_members(id,batch_id,user_id,created_at) values(?,'d',?,1)", (f'm{i}', f'u{i}'))
        db.execute("insert into courses (id,slug,title,cert_code,status,access_mode,created_at) values('c','c','Locked lab','TST','published','invite',1)")
        db.execute("insert into question_pools(id,title,domain_code,cert_code,created_at) values('p','Example','A','TST',1)")
        ids = [f'q{i}' for i in range(45)]
        for qid in ids:
            db.execute("insert into questions(id,pool_id,type,stem_md,options,answer,status,created_at) values(?,'p','single_choice',?,?,?,'live',1)", (qid, f'Question {qid}: which option is right?', json.dumps({'choices': [{'id': k, 'text': f'Option {k}'} for k in 'abcd']}), json.dumps({'choice': 'a'})))
        now = int(time.time() * 1000)
        db.execute("insert into exams(id,course_id,title,mode,status,cert_code,blueprint,audience,batch_id,duration_minutes,shuffle_questions,shuffle_options,starts_at,ends_at,created_at) values('mock','c','Whole class rush','simulation','published','TST',?,'batch','d',60,1,1,?,?,1)", (json.dumps([{'poolId': 'p', 'count': 45, 'questionIds': ids}]), now - 30000, now + 3600000))
        db.commit()
    env = dict(os.environ, ZAVUDEV_API_KEY='', ZAVU_EMAIL_SENDER_ID='', ZAVU_EMAIL_FROM='', LMS_EMAIL_SETUP='off', LMS_EXAM_SWEEP='off', LMS_REPORT_EMAIL='off',
               DATABASE_URL='file:' + fn.as_posix(), TURSO_AUTH_TOKEN='', BETTER_AUTH_URL=url, BETTER_AUTH_SECRET=secrets.token_hex(36), NODE_ENV='production')
    assert env['DATABASE_URL'].startswith('file:') and 'rush.db' in env['DATABASE_URL'] and not env['TURSO_AUTH_TOKEN'] and env['BETTER_AUTH_URL'] == url
    log = open(Path(folder) / 'server.log', 'w')
    server = subprocess.Popen(['node', 'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', str(port)], env=env, cwd=lms, stdout=log, stderr=subprocess.STDOUT)
    try:
        for _ in range(80):
            try:
                if urllib.request.urlopen(url + '/', timeout=2).status == 200: break
            except OSError: time.sleep(.25)
        else: raise SystemExit('LMS test server did not start')
        run = subprocess.run(['node', str(here / 'exam-rush.mjs'), url, str(n), password, str(first), think], cwd=lms)
        with closing(sqlite3.connect(fn)) as db:
            attempts = db.execute("select status,count(*) from exam_attempts group by status").fetchall()
            per_student = db.execute("select count(*),min(c),max(c) from (select count(*) c from exam_attempts group by user_id)").fetchone()
            answered = db.execute("select count(*),min(c),max(c) from (select count(response) c from attempt_responses group by attempt_id)").fetchone()
            stats = db.execute("select min(json_extract(stats,'$.attempts')),max(json_extract(stats,'$.attempts')) from questions").fetchone()
            orders = db.execute("select count(distinct question_set) from exam_attempts").fetchone()[0]
            setup = db.execute("select count(*) from student_password_setup").fetchone()[0]
            sessions = db.execute("select count(*) from session").fetchone()[0]
        print('DATABASE attempts', attempts, '| papers per student (students,min,max)', per_student, '| answers per paper (papers,min,max)', answered,
              '| times each question was counted (min,max)', stats, '| distinct papers', orders, '| own passwords set', setup, '| sessions left', sessions)
        ok = (run.returncode == 0 and attempts == [('submitted', n)] and per_student == (n, 1, 1) and answered == (n, 45, 45)
              and stats == (n, n) and orders == n and setup == n and sessions == 0)
    finally:
        server.terminate(); server.wait(timeout=15); log.close()
        errors = [l for l in open(Path(folder) / 'server.log', encoding='utf-8', errors='replace') if 'rror' in l or '⨯' in l]
        print('SERVER LOG error lines:', len(errors), *[e.strip()[:160] for e in errors[:6]], sep='\n  ')
print('RUSH PASS' if ok else 'RUSH FAIL')
sys.exit(0 if ok else 1)
