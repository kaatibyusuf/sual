$ErrorActionPreference='Stop'
$enc = New-Object Text.UTF8Encoding $false
$tm = Join-Path $PWD 'twa-manifest.json'
$t = [IO.File]::ReadAllText($tm)
$t = $t -replace '"backgroundColor":\s*"#[0-9A-Fa-f]{6}"','"backgroundColor": "#094570"'
[IO.File]::WriteAllText($tm,$t,$enc)
Get-ChildItem .\app\src\main\res\values\*.xml | ForEach-Object {
  $x=[IO.File]::ReadAllText($_.FullName)
  $n=[regex]::Replace($x,'(<color name="backgroundColor">)#[0-9A-Fa-f]{6,8}(</color>)','${1}#094570${2}')
  if($n -ne $x){[IO.File]::WriteAllText($_.FullName,$n,$enc); "updated $($_.Name)"}
}
Select-String -Path .\app\src\main\res\values\*.xml -Pattern 'name="backgroundColor"' | Select-Object -ExpandProperty Line
"done"
