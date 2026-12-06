# Compiles native/hotkey-helper.cs with the C# compiler built into Windows (.NET Framework 4).
$root = Split-Path $PSScriptRoot
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force "$root\resources" | Out-Null
& $csc /nologo /optimize /target:winexe /r:System.Drawing.dll /out:"$root\resources\hotkey-helper.exe" "$root\native\hotkey-helper.cs"
exit $LASTEXITCODE
