# Runs the project's checks: typecheck, then unit tests. Run from the project root.
$ErrorActionPreference = "Stop"

Write-Output "== Typecheck =="
npm run typecheck
if ($LASTEXITCODE -ne 0) { Write-Output "FAIL: typecheck"; exit 1 }

Write-Output "== Unit tests =="
npm run test
if ($LASTEXITCODE -ne 0) { Write-Output "FAIL: tests"; exit 1 }

Write-Output "OK: typecheck and tests passed."
exit 0
