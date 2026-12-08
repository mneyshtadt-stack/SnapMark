# Compiles native/hotkey-helper.cs with the C# compiler built into Windows (.NET Framework 4).
$root = Split-Path $PSScriptRoot
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force "$root\resources" | Out-Null
& $csc /nologo /optimize /target:winexe /r:System.Drawing.dll /out:"$root\resources\hotkey-helper.exe" "$root\native\hotkey-helper.cs"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
# csc builds differ byte for byte each time, so small updates compare this hash of the source instead of the exe
$ErrorActionPreference = 'Stop'
(Get-FileHash "$root\native\hotkey-helper.cs").Hash.ToLower() | Set-Content -NoNewline "$root\resources\hotkey-helper.source"
