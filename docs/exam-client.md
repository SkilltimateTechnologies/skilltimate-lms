# Skilltimate Exams — Windows portable release

Distribute only `desktop/release/Skilltimate-Exams.exe` via the authenticated `/api/exam-client` route. The old WebView2 ZIP and host are historical, not release inputs. The Electron portable target runs as the current user, unpacking the runtime under Windows temporary storage, not beside the download. It is not an installer, service or administrator tool.

## Student flow

1. Complete account activation and password setup in Learn before the assessment. An inbox may not be accessible in secure mode.
2. In Exams, download and run the single EXE on a compatible x64 Windows PC with Take a Test. Save other work first and make sure you know how to sign back into Windows.
3. Choose **Enter secure mode** and accept the Windows prompt. The app passes a short-lived, single-use launch ticket to Windows, not a student's credentials. Sign in to Learn in Take a Test. Select an assigned paper. Starting the paper starts its clock.
4. Submit, review the result and sign out. **Ctrl+Alt+Delete** is the Windows emergency exit. It does not pause, reset or submit a timed attempt. Reopen the launcher and resume if time remains.

## Trust and release checks

Windows, not Electron, enforces restrictions. The LMS checks `SecureBrowser.security.isEnvironmentSecure` periodically and uses a short-lived session-bound cookie. The server cannot independently attest the PC: client-reported status and the launcher header are not tamper-proof. A normal web session is download-only; admin preview is separate. Never use an unverified personal device as the sole security control for high-stakes testing.

In `desktop/electron` run `npm ci`, `npm test`, `npm run dist` on Windows. Sign and verify the portable build before a broad rollout; copy only the EXE from `dist` into `desktop/release`. Check the packaged manifest, SHA-256, clean startup/exit, download filename, byte equality and deployment trace. The launcher targets the production Learn domain. For local QA, isolate both build and test servers with a new SQLite DB and synthetic accounts, and intercept the OS handoff in a separate test harness. Do not activate lockdown on someone's working desktop.

Test the actual release on a supervised spare PC before rollout: Windows prompt, sign-in, restrictions on switching apps, clipboard and screen capture, answer save, emergency exit, resume with original deadline, submit and Studio grade. Verify that leaving the assessment restores Windows access. For high-stakes lab exams, plan a dedicated Windows kiosk account and a compatible managed entry flow; the portable launcher does not provision one.
