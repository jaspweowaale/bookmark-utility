# Builds local-only distribution packages for v0.1.0 public beta.
# Does not publish, upload, or submit anything -- output stays in dist/.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$version = (Get-Content manifest.json | ConvertFrom-Json).version
$dist = Join-Path $PSScriptRoot 'dist'
# Remove only this script's OWN prior outputs, not the whole dist/ folder --
# a blanket Remove-Item here previously destroyed dist/store-assets/
# (screenshots, promo tile) on every rebuild, since that's a sibling
# directory under dist/ that this script doesn't own and never recreates.
New-Item -ItemType Directory -Path $dist -Force | Out-Null
Get-ChildItem $dist -Filter 'extension-v*' -Directory | Remove-Item -Recurse -Force
Get-ChildItem $dist -Filter 'portable-v*' -Directory | Remove-Item -Recurse -Force
Get-ChildItem $dist -Filter 'bookmark-utility-*.zip' -File | Remove-Item -Force

# --- Extension package: trimmed zip, store-submission contents only ---
$extDir = Join-Path $dist "extension-v$version"
New-Item -ItemType Directory -Path $extDir | Out-Null
Copy-Item manifest.json, popup.html, popup.js, LICENSE, PRIVACY_POLICY.md -Destination $extDir
Copy-Item dashboard -Destination $extDir -Recurse
Copy-Item src -Destination $extDir -Recurse
Copy-Item _locales -Destination $extDir -Recurse
# Only the three manifest-referenced extension icons -- not the whole icons/
# folder, which also holds the portable exe's .ico and unrelated dev/source
# assets (an icon pack zip, a raw working PNG) that don't belong in the
# store-submission zip and previously got swept in by a blanket folder copy.
New-Item -ItemType Directory -Path (Join-Path $extDir 'icons') -Force | Out-Null
Copy-Item icons\icon16.png, icons\icon48.png, icons\icon128.png -Destination (Join-Path $extDir 'icons')
$extZip = Join-Path $dist "bookmark-utility-extension-v$version.zip"
Compress-Archive -Path "$extDir\*" -DestinationPath $extZip

# --- Portable package: rebuilt exe (self-contained via go:embed) + docs ---
& (Join-Path $PSScriptRoot 'build-release.ps1')
$portDir = Join-Path $dist "portable-v$version"
New-Item -ItemType Directory -Path $portDir | Out-Null
Copy-Item bookmarkutility.exe, LICENSE, PRIVACY_POLICY.md, README.md -Destination $portDir
$portZip = Join-Path $dist "bookmark-utility-portable-v$version.zip"
Compress-Archive -Path "$portDir\*" -DestinationPath $portZip

Write-Output "Extension package: $extZip"
Write-Output "Portable package : $portZip"
Get-FileHash $extZip, $portZip -Algorithm SHA256 | Format-Table Path, Hash -AutoSize
