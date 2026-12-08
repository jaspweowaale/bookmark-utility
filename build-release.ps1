# Reproducible release build for the portable Bookmark Utility backend.
#
# -ldflags="-s -w": strips the symbol table and DWARF debug info. Measured
#   effect: 11,032,064 -> 7,600,128 bytes (-31.1%) on this build.
# -trimpath: removes local build-machine filesystem paths from the binary.
#   Measured effect: the unoptimized build contained the developer's
#   Windows username in build-path metadata; -trimpath removes it
#   entirely (verified by byte-scanning both binaries for the literal
#   username string) — a privacy fix, not just a size one.
# CGO_ENABLED=0: explicit, not just the environment default (no C
#   toolchain is installed here) — keeps the build reproducible as a
#   single statically-linked binary even if a C compiler is ever added
#   to this machine for an unrelated reason later.
#
# Keep this SEPARATE from build-dev.ps1 (full debug info, for development)
# per the instruction to not ship a stripped build as the only one
# available for diagnosing a future bug report.

$ErrorActionPreference = 'Stop'
$env:GOROOT = Join-Path $env:USERPROFILE 'GoPortable\go'
$env:CGO_ENABLED = '0'
$goBin = Join-Path $env:USERPROFILE 'GoPortable\go\bin\go.exe'

Set-Location $PSScriptRoot

# Windows executable icon: regenerates rsrc_windows_amd64.syso from
# icons/bookmarkutility.ico via go-winres (pinned version, not @latest,
# so the resource is reproducible) before each build. `go run module@version`
# does not touch this module's go.mod/go.sum. --manifest none: icon only,
# no embedded application manifest. Go's linker picks up the .syso
# automatically because of its filename suffix -- no extra build flags.
& $goBin run github.com/tc-hib/go-winres@v0.3.3 simply --icon icons\bookmarkutility.ico --arch amd64 --manifest none
if ($LASTEXITCODE -ne 0) { throw "icon resource generation failed" }

& $goBin build -ldflags="-s -w" -trimpath -o bookmarkutility.exe .
if ($LASTEXITCODE -ne 0) { throw "build failed" }

$exe = Get-Item 'bookmarkutility.exe'
Write-Output "Release build OK: $($exe.Length) bytes"
