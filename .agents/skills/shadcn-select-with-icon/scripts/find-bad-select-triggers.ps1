# Lists <SelectTrigger> elements whose first child is a <span> (breaks icon + value layout).
# Run from the project root. Exit code 1 if matches are found.
$found = $false
Get-ChildItem -Path src -Recurse -Include *.tsx |
  Where-Object { $_.FullName -notmatch '\\components\\ui\\' } |
  ForEach-Object {
    $text = Get-Content -LiteralPath $_.FullName -Raw
    if ($text -match '(?s)<SelectTrigger[^>]*>\s*<span') {
      Write-Output "BAD: $($_.FullName)"
      $found = $true
    }
  }

if ($found) { exit 1 } else { Write-Output "OK: no <SelectTrigger> with a direct <span> child."; exit 0 }
