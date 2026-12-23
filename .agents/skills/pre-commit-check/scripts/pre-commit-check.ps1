# Deterministic pre-commit verification for psiquia.
# Run from the project root. Exits 0 only if all checks pass.
$ErrorActionPreference = "Stop"

Write-Output "== 1/4 Secret & .env check =="
$staged = git diff --cached --name-only
$badEnv = $staged | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '\.env\.example$' }
if ($badEnv) {
  Write-Output "FAIL: A .env file is staged ($badEnv)! Run: git reset HEAD .env"
  exit 1
}
Write-Output "OK: No .env files staged."

Write-Output "== 2/4 SelectTrigger <span> check =="
powershell -NoProfile -File .agents\skills\shadcn-select-with-icon\scripts\find-bad-select-triggers.ps1
if ($LASTEXITCODE -ne 0) {
  Write-Output "FAIL: Found <SelectTrigger> with a direct <span> child."
  exit 1
}

Write-Output "== 3/4 Typecheck =="
npm run typecheck
if ($LASTEXITCODE -ne 0) {
  Write-Output "FAIL: TypeScript typecheck failed."
  exit 1
}

Write-Output "== 4/4 Unit tests =="
npm run test
if ($LASTEXITCODE -ne 0) {
  Write-Output "FAIL: Unit tests failed."
  exit 1
}

Write-Output "ALL CHECKS PASSED."
exit 0
