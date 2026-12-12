param(
  [string]$Version = "1.0.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

npm install
npm run build
npm run test

$release = Join-Path $root "release"
$staging = Join-Path $release "NHEC-$Version"
if (Test-Path $release) {
  Remove-Item $release -Recurse -Force
}
New-Item -ItemType Directory -Path $staging -Force | Out-Null

$nodeExe = (Get-Command node).Source
Copy-Item $nodeExe (Join-Path $staging "node.exe")

New-Item -ItemType Directory -Path (Join-Path $staging "server") -Force | Out-Null
Copy-Item (Join-Path $root "packages\server\dist") (Join-Path $staging "server\dist") -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $staging "server\dist\db\migrations") -Force | Out-Null
Copy-Item (Join-Path $root "packages\server\src\db\migrations\*.sql") (Join-Path $staging "server\dist\db\migrations") -Force
Copy-Item (Join-Path $root "packages\server\package.json") (Join-Path $staging "server\package.json") -Force

New-Item -ItemType Directory -Path (Join-Path $staging "web") -Force | Out-Null
Copy-Item (Join-Path $root "packages\web\dist\*") (Join-Path $staging "web") -Recurse -Force

Copy-Item (Join-Path $root "node_modules") (Join-Path $staging "node_modules") -Recurse -Force
Copy-Item (Join-Path $root "deploy\config.example.json") (Join-Path $staging "config.json") -Force
Copy-Item (Join-Path $root "deploy\install.bat") (Join-Path $staging "install.bat") -Force
Copy-Item (Join-Path $root "deploy\update.bat") (Join-Path $staging "update.bat") -Force
Copy-Item (Join-Path $root "deploy\uninstall.bat") (Join-Path $staging "uninstall.bat") -Force
Copy-Item (Join-Path $root "deploy\post-install-check.bat") (Join-Path $staging "post-install-check.bat") -Force

$winswSource = Join-Path $root "deploy\winsw"
$winswDest = Join-Path $staging "winsw"
New-Item -ItemType Directory -Path $winswDest -Force | Out-Null
Copy-Item (Join-Path $winswSource "NHECService.xml") (Join-Path $staging "NHECService.xml") -Force
if (Test-Path (Join-Path $winswSource "WinSW.exe")) {
  Copy-Item (Join-Path $winswSource "WinSW.exe") (Join-Path $staging "WinSW.exe") -Force
}

$zipPath = Join-Path $release "NHEC-$Version.zip"
if (Test-Path $zipPath) {
  Remove-Item $zipPath -Force
}
& tar.exe -a -c -f $zipPath -C $release "NHEC-$Version"
$exitCode = $LASTEXITCODE
if ($exitCode -ne 0) {
  throw "Release archive failed with exit code $exitCode"
}
if (-not (Test-Path $zipPath) -or (Get-Item $zipPath).Length -eq 0) {
  throw "Release archive was not created"
}
Write-Host "Release created: $zipPath"
