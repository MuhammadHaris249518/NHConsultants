$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (Test-Path "node_modules") {
  Remove-Item "node_modules" -Recurse -Force
}
npm install
npm run build
npm run test

$node = (Get-Command node).Source
& $node --version
Write-Host "Clean build and test pass completed."
