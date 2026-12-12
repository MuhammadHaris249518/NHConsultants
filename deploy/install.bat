@echo off
setlocal

set "APPDIR=C:\NHEC\app"
set "DATADIR=D:\NHEC_Data"
set "BACKUPDIR=D:\NHEC_Backup"

if not exist "%APPDIR%" mkdir "%APPDIR%"
if not exist "%DATADIR%\db" mkdir "%DATADIR%\db"
if not exist "%DATADIR%\students" mkdir "%DATADIR%\students"
if not exist "%DATADIR%\_tmp" mkdir "%DATADIR%\_tmp"
if not exist "%DATADIR%\_trash" mkdir "%DATADIR%\_trash"
if not exist "%DATADIR%\logs" mkdir "%DATADIR%\logs"
if not exist "%BACKUPDIR%" mkdir "%BACKUPDIR%"

xcopy /E /I /Y "%~dp0*" "%APPDIR%" >nul
copy /Y "%APPDIR%\config.json" "%APPDIR%\config.json" >nul

if not exist "%APPDIR%\WinSW.exe" (
  echo WinSW.exe is missing from the release package.
  pause
  exit /b 1
)

copy /Y "%~dp0NHECService.xml" "%APPDIR%\NHECService.xml" >nul
"%APPDIR%\WinSW.exe" install
"%APPDIR%\WinSW.exe" start

timeout /t 3 /nobreak >nul
call "%APPDIR%\post-install-check.bat"

start "" "http://localhost:4780"
endlocal
