$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$root = (Get-Location).Path

# 1. Profile.jsx: swap the old size picker for the stepper
$profile = Join-Path $root 'src\pages\Profile.jsx'
$t = [IO.File]::ReadAllText($profile)
if ($t -match 'TextSizeStepper') {
  Write-Host 'Profile.jsx: already patched'
} else {
  $pattern = '(?s)\{typeof fontSize !== ''undefined'' && setFontSize && \(.*?</section>\s*\)\}'
  if (-not [regex]::IsMatch($t, $pattern)) { throw 'Could not find the text size block in Profile.jsx. Nothing was changed.' }
  $new = @'
{typeof fontSize !== 'undefined' && setFontSize && (
          <section className="pr-card">
            <p className="pr-card-title">Text size</p>
            <p className="pr-desc">Adjusts text size across the whole app.</p>
            <TextSizeStepper fontSize={fontSize} setFontSize={setFontSize} />
          </section>
        )}
'@
  $t = [regex]::Replace($t, $pattern, $new.TrimEnd())
  $t = "import TextSizeStepper from '../components/TextSizeStepper.jsx'`n" + $t
  [IO.File]::WriteAllText($profile, $t, $enc)
  Write-Host 'Profile.jsx: patched'
}

# 2. index.css: one rule per step, 0 to 100
$css = Join-Path $root 'src\index.css'
$c = [IO.File]::ReadAllText($css)
if ($c -match 'data-fontsize="100"') {
  Write-Host 'index.css: already has the size rules'
} else {
  $inv = [Globalization.CultureInfo]::InvariantCulture
  $lines = @('', '/* Text size 0-100 (Me > Preferences). 50 = 16px. Old keys small, medium, large, xlarge still work. */')
  foreach ($i in 0..20) {
    $v = $i * 5
    if ($v -le 50) { $px = 12 + ($v / 50) * 4 } else { $px = 16 + (($v - 50) / 50) * 8 }
    $lines += ('html[data-fontsize="{0}"] {{ font-size: {1}px; }}' -f $v, ([math]::Round($px, 1)).ToString($inv))
  }
  [IO.File]::AppendAllText($css, ($lines -join "`n") + "`n", $enc)
  Write-Host 'index.css: size rules added'
}
Write-Host 'Done. Reload the app and open Me > Preferences.'
