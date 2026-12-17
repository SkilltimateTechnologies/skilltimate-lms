#!/bin/bash
# Pushes out/ (logs, pictures and, after a clean run, the disk image) to the mac-build branch, so the
# result can be fetched with plain git. GitHub refuses files over 100 MB, so big files go in parts.
set -o pipefail
OUT="$PWD/out"; mkdir -p "$OUT"
[ -f "$OUT/ci.log" ] || echo "The build script did not start." > "$OUT/ci.log"
WORK="$(mktemp -d)"; cp -R "$OUT/." "$WORK/"; cd "$WORK" || exit 1
for f in *.dmg; do
  [ -f "$f" ] || continue
  shasum -a 256 "$f" > "$f.sha256"; split -b 90m "$f" "$f.part-"; rm "$f"
done
BRANCH="${RESULT_BRANCH:-mac-build}"
git init -q . && git checkout -q -b "$BRANCH"
git config user.name "Mac build"; git config user.email "mac-build@users.noreply.github.com"
git add -A && git commit -q -m "Mac exam client build of ${GITHUB_SHA:-unknown}"
git push -q -f "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" "$BRANCH" 2>&1 | sed "s/${GH_TOKEN}/***/g"
exit "${PIPESTATUS[0]}"
