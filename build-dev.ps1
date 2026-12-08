# Development build: full debug/symbol info retained, for use with a
# debugger or for diagnosing a bug report against a specific build.
# Deliberately NOT the build that ships — see build-release.ps1 for that.

$ErrorActionPreference = 'Stop'
$env:GOROOT = Join-Path $env:USERPROFILE 'GoPortable\go'
$goBin = Join-Path $env:USERPROFILE 'GoPortable\go\bin\go.exe'

Set-Location $PSScriptRoot

# Windows executable icon: see build-release.ps1 for why this step and
# the pinned go-winres version exist.
& $goBin run github.com/tc-hib/go-winres@v0.3.3 simply --icon icons\bookmarkutility.ico --arch amd64 --manifest none
if ($LASTEXITCODE -ne 0) { throw "icon resource generation failed" }

& $goBin build -o bookmarkutility-dev.exe .
if ($LASTEXITCODE -ne 0) { throw "build failed" }

$exe = Get-Item 'bookmarkutility-dev.exe'
Write-Output "Dev build OK: $($exe.Length) bytes (includes full debug info, not for distribution)"
