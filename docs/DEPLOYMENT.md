# Deployment

## Install

1. Extract the versioned release zip.
2. Right-click `install.bat` and run as administrator.
3. Confirm the page opens at `http://localhost:4780`.

The service stores application data under `D:\NHEC_Data` and backups under `D:\NHEC_Backup` by default.

## Pre-install requirements

- Windows 10 or 11
- `C:\NHEC\app` application folder
- `D:\NHEC_Data` data folder, or edit `config.json`
- `D:\NHEC_Backup` backup folder, or edit `config.json`
- Administrator access

## Update

1. Keep the existing data and backup drives connected.
2. Extract the new release zip.
3. Run `update.bat` as administrator.
4. The script stops WinSW, creates a database backup, retains the old app server and web folders, replaces the release, starts WinSW, and runs the post-install check.
5. Open `http://localhost:4780` and confirm the version on `/api/health`.

## Restore

1. Stop the NHEC service.
2. Copy the selected backup database from `D:\NHEC_Backup` to a temporary location.
3. Run `deploy\restore-test.ps1 -BackupFile <path>` on the delivery PC.
4. Back up the current `D:\NHEC_Data\db\app.db`.
5. Replace `app.db` only after the restore-test reports success.
6. Start the service and open the app.

## Power-loss recovery

- Stop the service with WinSW before unplugging or shutting down.
- If power is lost unexpectedly, start Windows and let WinSW restart NHEC automatically.
- Confirm `/api/health`, recent student records, and the latest backup.
- Do not copy a live SQLite file while the service is running.

## Uninstall

Run `uninstall.bat`. Application files are removed while the data and backup directories are preserved.
