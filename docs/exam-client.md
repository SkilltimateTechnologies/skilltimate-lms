# Skilltimate Exams — Windows client

Serve the v5.3 installer through the authenticated `/api/exam-client` route as `Skilltimate-Exams-Setup.exe`. Keep the deployment file at `desktop/release/Skilltimate-Exams.exe` to avoid distributing two large binaries. Setup installs per user, needs no administrator rights, and replaces the older v4.1 launcher in place. Nothing else has to be installed: no Safe Exam Browser, no Windows Take a Test, no services or system policies.

## Student flow

1. In Exams, download and run Setup once on an x64 Windows 10 or 11 PC. The installer and its guard are not code-signed yet: choose **Keep**, then **More info → Run anyway**. Smart App Control and some antivirus products block unsigned apps outright.
2. Open **Skilltimate Exams**. The screen switches to a separate exam desktop that shows only the app; other apps keep running untouched behind it. Sign in with the Learn username and password. A student with a temporary password sets a new one first and signs in again.
3. Select the assigned paper. Fixed papers share the scheduled cutoff; practice timing starts with the attempt. Answers save as they are chosen.
4. Submit and choose **Finish & exit** (or **Exit secure mode** on the sign-in page). Windows returns as it was. For a fixed-time exam the page says when results open: score, pass mark, topic results, answers and PDFs stay hidden from students everywhere until the shared window ends, then appear under Results in the normal Learn website. Practice results show at once.

If the app or the PC closes during an exam, open the app and sign in again: the same attempt continues with its original deadline. The timer never pauses.

## How the lock works

`desktop/electron/guard/Guard.cs` builds `SkilltimateGuard.exe` (C#, .NET Framework 4, present on every Windows 10/11). Opening the app starts the guard, which:

1. creates a separate Windows desktop and starts the app on it, then switches the screen to it once the app is ready;
2. swallows the Windows key, Alt+Tab, Alt+Esc, Ctrl+Esc, Ctrl+Shift+Esc, Alt+F4, Alt+Space and Print Screen on that desktop;
3. closes any other program that shows a window there and switches back if another desktop is shown;
4. returns to the normal desktop when the app ends, when the guard itself dies (a separate watcher process), when the app stops responding for 30 s or fails to open within 45 s.

The app window shows only the production LMS (`policy.cjs` pins the origin; every other request is cancelled). It gets a single-use launch ticket, enters `/assessment`, and answers the LMS's periodic `SecureBrowser.security.isEnvironmentSecure` check from the guard's state, using the unchanged v4 handshake and a session-bound cookie that the page renews every 15 s and the server accepts for 5 minutes, so a short loss of connection hides the paper ("Connection interrupted") and then continues by itself; after a longer one the student reopens the app and signs in again. When Windows' own screen (Ctrl+Alt+Del, UAC) or another app appears, the client covers the LMS window; the LMS then hides the paper and records the interruption in Live monitor, and continues by itself when the cover is removed.

**Limits.** Ctrl+Alt+Del cannot be blocked by any user-mode program; it is detected and recorded, and its options (Task Manager, Sign out) remain. Blocked shortcuts are counted only in the local `%LOCALAPPDATA%\Skilltimate Exams\guard.log`, not in the LMS. Virtual machines, a second device and remote-control tools already running are not detected. The server cannot attest the PC: the client-reported status and launcher header are not tamper-proof. **Ctrl+Alt+Shift+Q** on the exam desktop is an unadvertised supervisor emergency exit; the timer keeps running. The v4.1 launcher (Windows Take a Test) still works against the same handshake.

A normal web session can download the installer and view its own completed results and answer PDFs, but cannot take exams; admin preview is separate.

## Build and release checks

In `desktop/electron` on Windows: `npm ci`, `node -p "require('electron')"` (downloads the runtime), `npm test`, `npm run dist`. This compiles the guard with the Windows-bundled `csc.exe` and builds `dist/Skilltimate-Exams-Setup.exe`. Copy it to `desktop/release/Skilltimate-Exams.exe` and compare SHA-256. Sign both the installer and the guard before a broad rollout.

QA scripts (not packaged) need a production build of the LMS (`npm run build` with a disposable database) and Python:

- `python qa/e2e.py` — a disposable loopback LMS with a synthetic student, and the client behind its guard on a hidden desktop: sign in, start, answer, another app intrudes, submit, results, exit. Nothing changes on screen. `--setup` (first password inside the client), `--resume` (app closes mid-exam), `--soak` (80 s on the paper, longer than the lease), `--offline`.
- `python qa/e2e.py --live` — the same on the real screen (about 40 s) with real mouse clicks and keys, a photo of the screen and the blocked-key test. `--emergency` checks Ctrl+Alt+Shift+Q.
- `python qa/e2e.py --production-signin` — hidden desktop against the live LMS, stops at the sign-in page and never logs in.
- `python qa/safety.py` — guard time-outs with a stand-in app, hidden. `qa/watchdog.ps1` — live, kills the guard while locked.
- `qa/installed.ps1 [-Live]` — checks the copy installed on this PC against `dist/`.

Live runs take over the screen and fail if someone uses the keyboard or mouse meanwhile. Never run them, or any login, with real student accounts. A window can report kiosk and full screen while sitting in a corner: the app and the tests measure its size against the screen.

## Saving and load checks

The first active eligible paper takes priority on re-entry. Choice and flag changes save immediately; typed answers are coalesced for 300 ms and flushed before checking, moving questions or submitting. Transient saves and idempotent submissions retry with backoff. Only server-acknowledged answers count at timeout; unsynced edits cannot survive a forced close. Leaving the exam is not evidence of misconduct.

A whole class acts at the same moments, and the database has one writer: a transaction held open across several round trips makes everyone else wait in line. Starting a paper, grading at the deadline and setting a first password therefore read first and write once (guarded so a double click or a retry cannot apply twice); only an early manual submission still uses a transaction. Keep it that way. `python scripts/exam-rush.py . 200 95` runs the full student journey for a class behind one address against a disposable local build (never the live site) and checks the database afterwards; it must report no failed request.

The Node server checks expired attempts on Railway even after disconnects. LMS_EXAM_SWEEP=off disables the background job; on enables it for a dedicated isolated server. It does not run in development. A normal online submission is scored transactionally without waiting for the job. Run `node --expose-gc --import tsx scripts/exam-burst.ts` for the in-memory service test (509 synthetic users, 45 questions, three autosaves, resume, submit and duplicate delivery). This does not measure deployed database, network or login capacity. Never load-test the live LMS.

## Android app

The same Exams page offers the Android app: `/api/exam-client?platform=android` serves `desktop/release/Skilltimate-Exams.apk` (signed in only) as `Skilltimate-Exams.apk` with the Android package type, so a phone offers to install it. The app (package `com.skilltimate.exams`, Android 8+, source kept outside this repository) uses the same `portable-4` handshake, so the server treats it exactly like the Windows client, fixed exams included. Its lock is Android screen pinning: the student can unpin, which hides the paper and is recorded as leaving. Replace the file only with a build signed by the same key, or phones refuse the update.
