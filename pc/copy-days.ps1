# Copies day files from the phone to this PC.
# The phone's Downloads folder shows up through Windows Phone Link under %USERPROFILE%\CrossDevice.
# That folder is a view of the phone, not a copy, so this script makes the copy.
# It only copies. It never deletes, moves or overwrites anything.
param(
  [string]$To = (Join-Path $env:USERPROFILE 'Documents\runboard-days')
)
$ErrorActionPreference = 'Stop'

$files = @()
foreach ($phone in (Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE 'CrossDevice') -Directory -ErrorAction SilentlyContinue)) {
  $dl = Join-Path $phone.FullName 'storage\Download'
  if (Test-Path -LiteralPath $dl) { $files += Get-ChildItem -LiteralPath $dl -File -Filter 'runboard-*' }
}
if ($files.Count -eq 0) {
  Write-Host 'No day files found. Is the phone connected in Phone Link, and was a day file saved?'
  exit 1
}

New-Item -ItemType Directory -Force -Path $To | Out-Null
$copied = 0; $same = 0; $both = 0
foreach ($f in $files) {
  $dest = Join-Path $To $f.Name
  $srcHash = (Get-FileHash -LiteralPath $f.FullName).Hash
  if (Test-Path -LiteralPath $dest) {
    if ((Get-FileHash -LiteralPath $dest).Hash -eq $srcHash) { $same++; continue }
    # Same name, different content: keep both.
    $dest = Join-Path $To ('{0}.{1}{2}' -f $f.BaseName, (Get-Date -Format 'yyyyMMdd-HHmmss'), $f.Extension)
    $both++
  }
  Copy-Item -LiteralPath $f.FullName -Destination $dest
  if ((Get-FileHash -LiteralPath $dest).Hash -ne $srcHash) { throw "Copy check failed for $($f.Name). Nothing was deleted." }
  $copied++
}
Write-Host "Copied $copied, already here $same, kept both $both. Folder: $To"
