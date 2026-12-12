# Run from C:\Users\owner\sual   (PowerShell)
# Removes files nothing uses any more. Each file is checked first.
Set-Location C:\Users\owner\sual

function Remove-IfUnused($file, $pattern) {
  if (-not (Test-Path $file)) { Write-Host "skip (not found): $file"; return }
  $hits = Get-ChildItem src -Recurse -Include *.jsx,*.js | Select-String -Pattern $pattern | Where-Object { $_.Path -ne (Resolve-Path $file).Path }
  if ($hits) { Write-Host "KEPT $file, still referenced:"; $hits | ForEach-Object { "  " + $_.Path + ":" + $_.LineNumber } }
  else { Remove-Item $file; Write-Host "deleted $file" }
}

Remove-IfUnused "src\components\SplashScreen.jsx" "SplashScreen"
if (Test-Path "src\components\SplashScreen.css") { Remove-Item "src\components\SplashScreen.css"; Write-Host "deleted SplashScreen.css" }
Remove-IfUnused "src\pages\Badges.jsx" "pages/Badges|\./Badges\.jsx|/Badges'"
if (Test-Path "public\images\level-select\bg.jpg") { Remove-Item "public\images\level-select\bg.jpg"; Write-Host "deleted level-select bg.jpg" }

git restore vercel.json
git restore build/reports/problems/problems-report.html
Write-Host "done. now run: npm run build"
