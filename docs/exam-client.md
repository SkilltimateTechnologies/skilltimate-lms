# Skilltimate Exams — Windows portable release

Distribute only `desktop/release/Skilltimate-Exams.exe` via the authenticated `/api/exam-client` route. The old WebView2 ZIP and host are historical, not release inputs. The Electron portable target runs as the current user, unpacking the runtime under Windows temporary storage, not beside the download. It is not an installer, service or administrator tool.

## Student flow

1. Download the latest EXE from Learn → Exams. Replace version 2; old copies cannot start a new session. Choose **Open exam client**. The same app enters full screen. It doesn't launch Windows Take a Test, lock the desktop or clear the clipboard.
2. Sign in with your Learn account and change your temporary password if prompted. Sign in again after setup. Start an assigned paper. If you switch away the paper is hidden and the client reports an interruption. The timer keeps running.
3. Submit and wait for the saved result. **Finish & exit** or **Sign out** waits for Learn to confirm sign-out, then closes only the exam app. Retry if the network is down. A forced close is not a submission or a confirmed sign-out. Reopen the app to resume if time remains. Download available answer PDFs from Results in your browser.

## Trust and release checks

This is supervised full screen, not OS lockdown. Students can switch apps and capture their screen. Activity signals are not proof of misconduct. A sandboxed, isolated window uses a temporary in-memory browser partition. Only the pinned Learn origin can invoke the narrow desktop bridge; the ticket never travels in a URL. A single-use ticket, login-bound renewable lease and per-request server checks keep ordinary web sessions out of student attempts. They do not attest an unmanaged PC. Admin preview is separate.

Build on Windows in `desktop/electron` with `npm ci`, `npm test`, `npm run dist`. Verify the packaged EXE, icon, ASAR, signature status and hashes. Test the launch, exit, network errors, focus loss and recovery against a disposable database before publishing. Check authenticated download byte equality. Distribute only the verified EXE. Sign before broad distribution.

## Saving and load checks

The first active eligible paper takes priority on re-entry. Choice and flag changes save immediately; typed answers are coalesced for 300 ms and flushed before checking, moving questions or submitting. Transient saves and idempotent submissions retry with backoff. Only server-acknowledged answers count at timeout; unsynced edits cannot survive a forced close. Emergency exit is not evidence of misconduct.

The Node server checks expired attempts on Railway even after disconnects. LMS_EXAM_SWEEP=off disables the background job; on enables it for a dedicated isolated server. It does not run in development. A normal online submission is scored transactionally without waiting for the job. Run `node --expose-gc --import tsx scripts/exam-burst.ts` for the in-memory service test (509 synthetic users, 30 questions, three autosaves, resume, submit and duplicate delivery). This does not measure deployed database, network or login capacity. Never load-test the live LMS.