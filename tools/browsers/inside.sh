#!/usr/bin/env bash
# Runs inside mcr.microsoft.com/playwright (see run.mjs). /src is the frontend,
# read-only; it is copied without node_modules, installed for Linux, built, and
# the journeys run in Firefox and WebKit. The log and whatever the failures left
# behind (screenshots, error context) go to /out, so they outlive the container.
set -u
mkdir -p /app /out
cd /src
tar --exclude=./node_modules --exclude=./dist --exclude=./coverage \
  --exclude=./test-results --exclude=./playwright-report -cf - . | (cd /app && tar xf -)
cd /app
{
  echo "== npm ci"
  npm ci --no-audit --no-fund 2>&1 | tail -3
  echo "== vite build"
  npx vite build 2>&1 | tail -2
  echo "== playwright test $*"
  npx playwright test -c playwright.browsers.config.ts --reporter=list "$@" 2>&1
  code=$?
  echo "== exit $code"
  echo "$code" > /out/exit-code
} | tee /out/run.log
rm -rf /out/test-results
if [ -d /app/test-results ]; then cp -r /app/test-results /out/; fi
exit "$(cat /out/exit-code)"
