$ErrorActionPreference = 'Stop'
$enc = New-Object Text.UTF8Encoding $false
$colors = [ordered]@{
  themeColor                 = '#F0F8FF'
  themeColorDark             = '#0B1426'
  navigationColor            = '#FFFFFF'
  navigationColorDark        = '#16253F'
  navigationDividerColor     = '#D3E6F4'
  navigationDividerColorDark = '#27395B'
  backgroundColor            = '#094570'
}

# 1) app\build.gradle: the twaManifest map near the top
$g = Join-Path $PWD 'app\build.gradle'
$t = [IO.File]::ReadAllText($g)
foreach ($k in $colors.Keys) {
  $pat = "(?<![A-Za-z])$k(\s*:\s*)(['""])#[0-9A-Fa-f]{6,8}\2"
  if (-not [regex]::IsMatch($t, $pat)) { throw "build.gradle: could not find $k" }
  $t = [regex]::Replace($t, $pat, "$k`${1}`${2}$($colors[$k])`${2}")
}
$t = [regex]::Replace($t, 'versionCode\s+\d+', 'versionCode 11')
[IO.File]::WriteAllText($g, $t, $enc)

# 2) twa-manifest.json: keep it in step
$m = Join-Path $PWD 'twa-manifest.json'
$j = [IO.File]::ReadAllText($m)
foreach ($k in $colors.Keys) {
  $pat = "(""$k""\s*:\s*"")#[0-9A-Fa-f]{6,8}("")"
  if ([regex]::IsMatch($j, $pat)) { $j = [regex]::Replace($j, $pat, "`${1}$($colors[$k])`${2}") }
}
$j = [regex]::Replace($j, '("appVersionCode"\s*:\s*)\d+', '${1}11')
[IO.File]::WriteAllText($m, $j, $enc)

Select-String -Path $g -Pattern 'themeColor|navigationColor|navigationDividerColor|backgroundColor|versionCode' | Where-Object { $_.Line -notmatch 'resValue' } | ForEach-Object { $_.Line.Trim() }
'done'
