# Skilltimate Exams for Mac

The Mac version of the exam app: one window, locked full screen, showing only the live
Skilltimate Learn exam pages. Same sign-in, exam list, paper and result page as the Windows app.

- App: `Skilltimate Exams.app`, version 1.0.0, bundle id `com.skilltimate.exams`
- Download: `Skilltimate-Exams-Mac.dmg`, one file for Apple Silicon and Intel Macs (about 200 MB)
- Needs macOS 13 (Ventura) or newer
- Signed "ad hoc" (no Apple Developer account), so macOS asks each student to approve it once

## How the lock works

There is no separate guard program. The app uses macOS's own kiosk mode: full screen, with the
Dock, menu bar, app switching and Force Quit turned off. It needs no administrator rights and
ends when the app quits.

- The window refuses screenshots and screen recording.
- Only `learn.skilltimate.com` can be opened or contacted from the window.
- With a second display attached (cable, AirPlay or Sidecar) the exam does not open, and it
  closes if one is attached part-way. The lock comes off on that page so the student can
  disconnect the display.
- If anything else takes the keyboard (the test opens TextEdit), the LMS page hides the paper,
  records "away", and the app pulls itself back to the front within about two seconds.
- Control+Option+Shift+Q closes the app at once (Force Quit is off while it runs).

It is weaker than the Windows guard: it does not run on a separate desktop and cannot stop
another program from starting. What it does is cover the screen, hide the paper and record the
moment something else comes forward.

## What a student does

1. Open `Skilltimate-Exams-Mac.dmg` and drag **Skilltimate Exams** to **Applications**.
2. Open it from Applications. macOS says it cannot verify the app. Click **Done**.
3. Apple menu → **System Settings** → **Privacy & Security** → scroll down → **Open Anyway**,
   then confirm with the Mac's password. (macOS 14 and older: Control-click the app → **Open**.)
4. From then on it opens normally: sign in, **Start exam**.

Step 3 goes away only with an Apple Developer membership (signing and notarising the app).

## Build and test

A Mac app can only be built on a Mac. This PC is Windows, so the build runs on GitHub's Macs:

- Source copy for the build: branch `mac-client` of the LMS repository, folder `desktop/mac/`,
  workflow `.github/workflows/mac-client.yml`. Pushing that branch starts a build. `main` and
  the live site are not touched.
- `qa/ci.sh` builds the LMS for a disposable test server, runs the unit tests, runs
  `qa/e2e.py` in six modes on the Mac's real screen, packages the disk image, and starts the
  packaged app once (Apple Silicon half and Intel half).
- `qa/publish.sh` pushes the logs, pictures and the disk image (in parts under 100 MB) to the
  branch `mac-build` (Apple Silicon Mac) and `mac-build-intel` (Intel Mac). Fetch them with git,
  join the parts with `cat`, and compare with the `.sha256` file.

To rebuild: copy this folder over `desktop/mac/` in a clone on `mac-client`, commit, push, and
wait about ten minutes for `mac-build` to change.

`qa/e2e.py` takes over the screen of the Mac it runs on. Do not run it on a Mac someone is using.

## Not yet checked by a person

Everything above was checked by the automated run on GitHub's two Macs. Nobody has yet:

- gone through the "Open Anyway" approval on a student's Mac,
- used it on a MacBook with a notch, a trackpad and Spotlight,
- tried a real second display (the test only pretends one is attached).
