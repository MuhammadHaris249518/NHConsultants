@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4780/api/health' -TimeoutSec 10; " ^
 "if ($response.StatusCode -ne 200) { exit 1 }; " ^
 "Write-Output $response.Content"
