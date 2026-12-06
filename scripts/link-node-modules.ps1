# Keeps node_modules out of OneDrive: moves it to %LOCALAPPDATA%\SnapMark-dev\node_modules and
# leaves a junction in its place. npm replaces the junction with a real folder on install, so run this after `npm install`.
$root = Split-Path $PSScriptRoot
$here = Join-Path $root 'node_modules'
$local = Join-Path $env:LOCALAPPDATA 'SnapMark-dev\node_modules'
$item = Get-Item $here -Force -ErrorAction SilentlyContinue
if ($item -and $item.LinkType -eq 'Junction') { "node_modules is already a junction"; exit 0 }
New-Item -ItemType Directory -Force $local | Out-Null
if ($item) {
    robocopy $here $local /E /MOVE /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { Write-Error "robocopy failed ($LASTEXITCODE); node_modules left in place"; exit 1 }
    if (Test-Path $here) { Remove-Item $here -Recurse -Force -Confirm:$false }
}
cmd /c mklink /J "$here" "$local" | Out-Null
"node_modules -> $local"
