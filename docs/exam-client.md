# Skilltimate Exams — Windows portable release

Distribute only `desktop/release/Skilltimate-Exams.exe` via the authenticated `/api/exam-client` route. Use v4. Older launchers, including the app-only v3, cannot obtain a new launch. The Electron portable target runs as the current user, unpacking the runtime under Windows temporary storage, not beside the download. It is not an installer, service or administrator tool.

## Student flow

1. Complete password setup in Learn before the assessment when possible. Students who finish setup in Take a Test must sign in again after the secure environment is rechecked.
2. In Exams, download and run the single EXE on a compatible x64 Windows PC with Take a Test. Save other work first and make sure you know how to sign back into Windows.
3. Choose **Enter secure mode** and accept the Windows prompt. The app passes a short-lived, single-use launch ticket to Windows, not a student's credentials. Sign in to Learn in Take a Test. Select an assigned paper. Fixed papers share the scheduled cutoff. Practice timing starts with the attempt.
4. Submit, review the saved result and choose **Finish & exit** to sign out and request that Windows close Take a Test. **Ctrl+Alt+Delete** is the Windows emergency exit. It does not pause, reset or submit a timed attempt. Reopen the launcher and resume if time remains.

## Trust and release checks

Windows, not Electron, enforces restrictions. The LMS checks `SecureBrowser.security.isEnvironmentSecure` periodically and uses a short-lived session-bound cookie. The server cannot independently attest the PC: client-reported status and the launcher header are not tamper-proof. A normal web session can download the EXE and view its own eligible completed results and answer PDFs, but cannot take exams; admin preview is separate. Never use an unverified personal device as the sole security control for high-stakes testing.

In `desktop/electron` run `npm ci`, `npm test`, `npm run dist` on Windows. Sign and verify the portable build before a broad rollout; copy only the EXE from `dist` into `desktop/release`. Check the packaged manifest, SHA-256, clean startup/exit, download filename, byte equality and deployment trace. The launcher targets the production Learn domain. For local QA, isolate both build and test servers with a new SQLite DB and synthetic accounts, and intercept the OS handoff in a separate test harness. Do not activate lockdown on someone's working desktop.

Test the actual release on a supervised spare PC before rollout: Windows prompt, sign-in, restrictions on switching apps, clipboard and screen capture, answer save, emergency exit, resume with original deadline, submit and Studio grade. Verify that leaving the assessment restores Windows access. For high-stakes lab exams, plan a dedicated Windows kiosk account and a compatible managed entry flow; the portable launcher does not provision one.

## Saving and load checks

The first active eligible paper takes priority on secure re-entry. Choice and flag changes save immediately; typed answers are coalesced for 300 ms and flushed before checking, moving questions or submitting. Transient saves and idempotent submissions retry with backoff. Only server-acknowledged answers count at timeout; unsynced edits cannot survive a forced close. Emergency exit is not evidence of misconduct.

The Node server checks expired attempts on Railway even after disconnects. LMS_EXAM_SWEEP=off disables the background job; on enables it for a dedicated isolated server. It does not run in development. A normal online submission is scored transactionally without waiting for the job. Run `node --expose-gc --import tsx scripts/exam-burst.ts` for the in-memory service test (509 synthetic users, 45 questions, three autosaves, resume, submit and duplicate delivery). This does not measure deployed database, network or login capacity. Never load-test the live LMS.