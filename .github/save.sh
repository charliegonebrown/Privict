#!/usr/bin/env bash
# Commits a generated file if it changed: save.sh <file> <message>
set -euo pipefail
[ -f "$1" ] || exit 0
git add "$1"
git diff --cached --quiet && exit 0
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -qm "$2"
git pull -q --rebase origin main
git push -q origin HEAD:main
