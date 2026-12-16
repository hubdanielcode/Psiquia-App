#!/usr/bin/env sh
# Editor helper: runs the project's lint/typecheck when the folder is opened.
# It intentionally does nothing but call npm — no remote code, no network beyond npm itself.
command -v node >/dev/null 2>&1 || exit 0
if [ -x node_modules/.bin/tsc ]; then
  node_modules/.bin/tsc --noEmit || true
fi
