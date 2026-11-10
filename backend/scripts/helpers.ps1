$script:utf8 = New-Object Text.UTF8Encoding $false
function L($m, $c = 'Gray') { $script:log += $m; Write-Host $m -ForegroundColor $c }
function Put($f, $txt) {
  $p = Join-Path (Get-Location) $f
  New-Item -ItemType Directory -Force (Split-Path $p) | Out-Null
  [IO.File]::WriteAllText($p, $txt, $script:utf8)
  L "ECRIT       $f" Green
}
# Remplace TOUTES les occurrences de $old par $new (new peut etre vide)
function Rep($f, $old, $new) {
  if (!(Test-Path $f)) { L "ABSENT      $f" Red; return }
  $p = (Resolve-Path $f).Path
  $c = [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8)
  $old = $old -replace "`r`n", "`n"; $new = $new -replace "`r`n", "`n"
  if ($c.Contains("`r`n")) { $old = $old.Replace("`n", "`r`n"); $new = $new.Replace("`n", "`r`n") }
  if ($new -ne '' -and $c.Contains($new)) { L "deja fait   $f" DarkGray; return }
  if (!$c.Contains($old)) { L "NON TROUVE  $f :: $($old.Trim().Split("`n")[0].Trim())" Yellow; return }
  [IO.File]::WriteAllText($p, $c.Replace($old, $new), $script:utf8)
  L "OK          $f" Green
}
function RepBlock($f, $start, $end, $new) {
  if (!(Test-Path $f)) { L "ABSENT      $f" Red; return }
  $p = (Resolve-Path $f).Path
  $c = [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8)
  $i = $c.IndexOf($start)
  if ($i -lt 0) { L "NON TROUVE  $f :: debut $($start.Trim())" Yellow; return }
  $j = $c.IndexOf($end, $i + $start.Length)
  if ($j -lt 0) { L "NON TROUVE  $f :: fin $($end.Trim())" Yellow; return }
  $nl = if ($c.Contains("`r`n")) { "`r`n" } else { "`n" }
  $new = ($new -replace "`r`n", "`n").Replace("`n", $nl)
  [IO.File]::WriteAllText($p, $c.Substring(0, $i) + $new + $c.Substring($j), $script:utf8)
  L "OK          $f (bloc)" Green
}
function Sx($f, $pattern, $repl, $marker) {
  $p = (Resolve-Path $f).Path
  $c = [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8)
  if ($c.Contains($marker)) { L "deja fait   $f ($marker)" DarkGray; return }
  $rx = [regex]::new($pattern)
  if (!$rx.IsMatch($c)) { L "NON TROUVE  $f :: $marker" Yellow; return }
  [IO.File]::WriteAllText($p, $rx.Replace($c, $repl.Replace('|NL|', "`n"), 1), $script:utf8)
  L "OK          $f ($marker)" Green
}
function Verifier($message) {
  Write-Host "`nTypecheck..." -ForegroundColor Cyan
  $tc = npm run typecheck 2>&1 | Out-String
  Write-Host "Build..." -ForegroundColor Cyan
  $bd = npm run build 2>&1 | Out-String
  $res = "=== CONSOLE ===`n$($script:log -join "`n")`n`n=== TYPECHECK ===`n$tc`n=== BUILD ===`n$bd"
  $ok = ($tc -notmatch 'error TS') -and ($bd -notmatch 'error TS') -and (($script:log -join "`n") -notmatch 'NON TROUVE|ABSENT')
  if ($ok) {
    git add -A .
    $sens = git diff --cached --name-only | Select-String -Pattern '\.env($|\.bak)|storage/|\.git_lots|backend_backup'
    if ($sens) { Write-Host "ATTENTION fichiers sensibles, pas de commit:" -ForegroundColor Red; $sens; git reset -q }
    else { git commit -m $message | Out-Null; $res += "`n=== GIT ===`n$(git log --oneline -3 | Out-String)"; Write-Host "Compilation OK: commit fait." -ForegroundColor Green }
  } else { Write-Host "Pas de commit: erreurs ou NON TROUVE (voir le log)." -ForegroundColor Yellow }
  $res | Set-Clipboard
  Write-Host $res
  Write-Host "Tout est copie dans le presse-papiers: colle-le ici." -ForegroundColor Green
}