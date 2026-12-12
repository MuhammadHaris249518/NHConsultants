@echo off
setlocal
set "APPDIR=C:\NHEC\app"

if exist "%APPDIR%\WinSW.exe" "%APPDIR%\WinSW.exe" stop
rem Use SQLite backup when node and better-sqlite3 are available.
if exist "%APPDIR%\node.exe" (
  if exist "D:\NHEC_Data\db\app.db" (
    "%APPDIR%\node.exe" -e "const Database=require('./node_modules/better-sqlite3'); const fs=require('node:fs'); const path=require('node:path'); const db=new Database('D:\\\\NHEC_Data\\\\db\\\\app.db'); const backupDir='D:\\\\NHEC_Backup'; fs.mkdirSync(backupDir,{recursive:true}); const stamp=new Date().toISOString().replace(/[:.]/g,'-'); db.exec(`VACUUM INTO '${path.join(backupDir,'nhec-before-update-'+stamp+'.db').replace(/'/g,\"''\")}'`); db.close();" >nul
  )
)

if not exist "%APPDIR%\updates" mkdir "%APPDIR%\updates"
set "STAMP=%DATE:~-4%%DATE:~4,2%%DATE:~7,2%-%TIME:~0,2%%TIME:~3,2%%TIME:~6,2%"
set "STAMP=%STAMP: =0%"
if not exist "%APPDIR%\updates\%STAMP%" mkdir "%APPDIR%\updates\%STAMP%"
xcopy /E /I /Y "%APPDIR%\server" "%APPDIR%\updates\%STAMP%\server" >nul
xcopy /E /I /Y "%APPDIR%\web" "%APPDIR%\updates\%STAMP%\web" >nul

rem Copy update package contents into app, preserving config and data directories.
xcopy /E /I /Y "%~dp0*" "%APPDIR%" >nul

if exist "%APPDIR%\WinSW.exe" (
  "%APPDIR%\WinSW.exe" start
  timeout /t 3 /nobreak >nul
  call "%APPDIR%\post-install-check.bat"
) else (
  echo WinSW.exe is missing. Update could not restart the service.
  exit /b 1
)
endlocal
