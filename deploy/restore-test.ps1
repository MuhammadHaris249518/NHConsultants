param(
  [Parameter(Mandatory=$true)]
  [string]$BackupFile
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}
$testDir = Join-Path $env:TEMP "NHEC-Restore-Test"
if (Test-Path $testDir) {
  Remove-Item $testDir -Recurse -Force
}
New-Item -ItemType Directory -Path $testDir | Out-Null
Copy-Item $BackupFile (Join-Path $testDir "app.db") -Force

node -e "const Database=require('better-sqlite3'); const db=new Database(process.argv[1],{readonly:true}); console.log(db.prepare('SELECT COUNT(*) AS count FROM sqlite_master').get().count); db.close()" (Join-Path $testDir "app.db")
Write-Host "Restore test database opened successfully: $testDir\app.db"
