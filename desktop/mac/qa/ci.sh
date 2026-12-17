#!/bin/bash
# Build Mac: builds the LMS for a disposable test server, tests the Mac exam client on the real
# screen, packages it and starts the packaged app once. Everything it learns goes to out/.
set -o pipefail
ROOT="$PWD"; OUT="$ROOT/out"; MAC="$ROOT/desktop/mac"; mkdir -p "$OUT"
exec > >(tee "$OUT/ci.log") 2>&1
git rev-parse HEAD > "$OUT/commit.txt"
failed=""
step() { echo; echo "=== $* ($(date +%H:%M:%S))"; }
front() { lsappinfo info -only name "$(lsappinfo front 2>/dev/null)" 2>/dev/null | tr -d '\n'; }
finish() { echo; if [ -z "$failed" ]; then echo "CI RESULT: PASS"; else echo "CI RESULT: FAIL:$failed"; fi; sleep 1; [ -z "$failed" ]; exit $?; }

step "Machine"
sw_vers | tr '\n' ' '; echo; uname -m; echo "node $(node -v) npm $(npm -v) $(python3 --version)"
system_profiler SPDisplaysDataType 2>/dev/null | grep -E "Resolution|Displays:|Display Type|Online" | sed 's/^ *//' | tr '\n' ';'; echo
echo "in front before anything: $(front)"

step "LMS install"
(npm ci --no-audit --no-fund || npm install --no-audit --no-fund) > "$OUT/lms-install.log" 2>&1 || { tail -30 "$OUT/lms-install.log"; failed="$failed lms-install"; finish; }
tail -2 "$OUT/lms-install.log"

step "LMS build (isolated database)"
rm -f .verify-build.db
python3 - <<'EOF'
import sqlite3, glob
db = sqlite3.connect('.verify-build.db')
for f in sorted(glob.glob('drizzle/*.sql')): db.executescript(open(f, encoding='utf-8').read())
db.commit(); db.close()
EOF
( export DATABASE_URL="file:$ROOT/.verify-build.db" TURSO_AUTH_TOKEN= BETTER_AUTH_URL=http://127.0.0.1:3999 \
    BETTER_AUTH_SECRET="$(node -p 'require("crypto").randomBytes(36).toString("hex")')" \
    ZAVUDEV_API_KEY= ZAVU_EMAIL_SENDER_ID= ZAVU_EMAIL_FROM= LMS_EMAIL_SETUP=off LMS_EXAM_SWEEP=off LMS_REPORT_EMAIL=off
  npm run build ) > "$OUT/lms-build.log" 2>&1 || { tail -40 "$OUT/lms-build.log"; failed="$failed lms-build"; finish; }
grep -E "Compiled|error" "$OUT/lms-build.log" | tail -3; rm -f .verify-build.db

step "Client install"
cd "$MAC" || finish
(npm ci --no-audit --no-fund || npm install --no-audit --no-fund) > "$OUT/client-install.log" 2>&1 || { tail -30 "$OUT/client-install.log"; failed="$failed client-install"; finish; }
tail -2 "$OUT/client-install.log"
# Newer npm holds back install scripts; Electron's is the one that fetches the app itself.
[ -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ] || node node_modules/electron/install.js || { failed="$failed electron-download"; finish; }
node_modules/electron/dist/Electron.app/Contents/MacOS/Electron --version
echo "oldest macOS this Electron runs on: $(/usr/libexec/PlistBuddy -c "Print :LSMinimumSystemVersion" node_modules/electron/dist/Electron.app/Contents/Info.plist)"

step "Client unit tests"
npm test 2>&1 | grep -E "^(not ok|# (tests|pass|fail))|✖|ℹ (tests|pass|fail)" ; [ "${PIPESTATUS[0]}" = 0 ] || failed="$failed unit-tests"

export SKILLTIMATE_QA_OUT="$OUT" SKILLTIMATE_LMS="$ROOT"
for mode in "" --resume --offline --emergency --screens --production-signin; do
  step "End to end ${mode:-full}"
  python3 qa/e2e.py $mode 2>&1 | cut -c1-900
  [ "${PIPESTATUS[0]}" = 0 ] || failed="$failed e2e${mode:--full}"
  echo "in front afterwards: $(front)"
done

if [ "${SKILLTIMATE_CI_PACKAGE:-1}" != 1 ]; then echo; echo "packaging is done on the other build Mac"; finish; fi

step "Package (universal disk image, signed without an Apple account)"
npx electron-builder --mac dmg --universal --publish never > "$OUT/package.log" 2>&1 || { tail -40 "$OUT/package.log"; failed="$failed package"; finish; }
grep -E "•|error" "$OUT/package.log" | cut -c1-220 | tail -25
APP="$(ls -d dist/mac*/Skilltimate\ Exams.app | head -1)"; DMG="dist/Skilltimate-Exams-Mac.dmg"
ls -l dist | cut -c1-160

step "Inspect the app"
BIN="$APP/Contents/MacOS/Skilltimate Exams"
lipo -archs "$BIN"
codesign --verify --deep --strict --verbose=2 "$APP" 2>&1 | tail -3 || failed="$failed codesign"
codesign -dv --verbose=2 "$APP" 2>&1 | grep -E "Identifier|Signature|TeamIdentifier|flags|Format" | tr '\n' ';'; echo
/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" -c "Print :CFBundleShortVersionString" -c "Print :LSMinimumSystemVersion" "$APP/Contents/Info.plist" | tr '\n' ' '; echo
du -sh "$APP" | cut -f1; ls "$APP/Contents/Resources" | tr '\n' ' '; echo
echo "Gatekeeper's view of a downloaded copy (a refusal is expected without an Apple Developer ID):"
rm -rf /tmp/quarantined.app; cp -R "$APP" /tmp/quarantined.app
xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;" /tmp/quarantined.app
spctl -a -t exec -vv /tmp/quarantined.app 2>&1 | cut -c1-200; rm -rf /tmp/quarantined.app

step "Disk image"
shasum -a 256 "$DMG"; ls -l "$DMG" | awk '{print $5 " bytes"}'
hdiutil verify "$DMG" 2>&1 | tail -1
MNT="$(mktemp -d)"; hdiutil attach "$DMG" -nobrowse -readonly -mountpoint "$MNT" > /dev/null 2>&1 && { ls -la "$MNT" | awk '{print $1, $NF}' | tr '\n' ';'; echo; hdiutil detach "$MNT" > /dev/null 2>&1; } || failed="$failed dmg-mount"

smoke() { # $1 label, $2 seconds to wait, rest: command prefix
  local label="$1" limit="$2"; shift 2
  step "Start the packaged app ($label): it talks to the live LMS and stops at the sign-in page"
  "$@" "$BIN" > "$OUT/packaged-$label.log" 2>&1 &
  local pid=$! waited=0
  while [ $waited -lt "$limit" ] && kill -0 $pid 2>/dev/null && ! front | grep -q "Skilltimate Exams"; do sleep 2; waited=$((waited + 2)); done
  sleep 12
  if ! kill -0 $pid 2>/dev/null; then echo "FAIL exited early"; tail -5 "$OUT/packaged-$label.log"; failed="$failed packaged-$label"
  elif front | grep -q "Skilltimate Exams"; then echo "in front and locked after about $waited s"
  else echo "FAIL running but never came to the front in $limit s; in front: $(front)"; failed="$failed packaged-$label"; fi
  screencapture -x "$OUT/packaged-$label-real-screen.png" 2>&1 | head -2
  kill $pid 2>/dev/null; sleep 2; kill -9 $pid 2>/dev/null; sleep 1
  grep -v "^$" "$OUT/packaged-$label.log" | tail -4 | cut -c1-200
}
smoke native 60
if [ "$(uname -m)" = arm64 ] && arch -x86_64 /usr/bin/true 2>/dev/null; then smoke intel 180 arch -x86_64; else echo; echo "Intel half not started here (no Rosetta or already Intel)"; fi

if [ -z "$failed" ]; then cp "$DMG" "$OUT/"; echo; echo "disk image published with the results"; fi
finish
