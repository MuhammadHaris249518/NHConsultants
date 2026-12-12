# NH Consultants Student Profile Management System

A local, offline-capable student profile management system for NH Educational Consultant (NHEC), Islamabad.

## Overview

The system manages student profiles, documents, university applications, status history, Excel imports, messages, searches, exports, and backups.

- Runs on one Windows office PC
- Uses SQLite as the local source of truth
- Stores files on normal Windows folders
- Supports LAN configuration later
- Has no cloud hosting, telemetry, or remote-access component

## Technology Stack

- Node.js 22 LTS
- TypeScript
- Fastify
- better-sqlite3
- React
- Vite
- React Router
- Zod
- Vitest
- ExcelJS
- pdfmake
- Archiver
- WinSW

## Repository Structure

```text
nhec-system/
├── packages/
│   ├── shared/      # Registry, schemas, completeness, validity
│   ├── server/      # Fastify API, SQLite, modules, storage
│   └── web/         # React application
├── deploy/          # Windows install, update, uninstall, and service scripts
├── docs/            # Deployment, architecture, user guide, and handover files
└── scripts/         # Development and clean-build helpers
```

## Development

Requirements:

- Windows 10 or 11
- Node.js 22 LTS
- npm

Install dependencies:

```powershell
npm install
```

Build the project:

```powershell
npm run build
```

Run tests:

```powershell
npm run test
```

Start development mode:

```powershell
npm run dev
```

Development access:

```text
http://127.0.0.1:4780
```

For production, use the prebuilt release folder and bundled `node.exe`. Do not run `npm run` on the client PC.

## Deployment

Full deployment, update, restore, and power-loss instructions are in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

The default production layout is:

```text
C:\NHEC\app\
D:\NHEC_Data\
D:\NHEC_Backup\
```

LAN instructions are in [docs/PHASE2_LAN.md](./docs/PHASE2_LAN.md).

## Documentation

- [Deployment guide](./docs/DEPLOYMENT.md)
- [NHEC user guide](./docs/USER_GUIDE.md)
- [Architecture](./docs/ARCHITECTURE.md)
- [LAN setup notes](./docs/PHASE2_LAN.md)
- [Handover checklist](./docs/HANDOVER_CHECKLIST.md)

## Security and Data

- SQLite database: `D:\NHEC_Data\db\app.db`
- Student files: `D:\NHEC_Data\students\`
- Backups: `D:\NHEC_Backup\`
- Passwords use Argon2id
- Sessions use HttpOnly and SameSite cookies
- Internal documents are excluded from messages and exports unless explicitly included
- No outbound telemetry or update checks
- No default administrator credentials

## Input Files

Place the original blank application forms and the 2026 legacy Word table in [docs/inputs](./docs/inputs).

Until they are provided, placeholder files clearly mark the missing sources. The current Phase 3 registry remains based on the agreed preliminary fields.

## Building a Release

From the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\deploy\build-release.ps1" -Version "1.0.0"
```

The output is placed in:

```text
release\NHEC-1.0.0\
release\NHEC-1.0.0.zip
```

## License

Internal project for NH Educational Consultant. License terms should be confirmed before public distribution.
