# Architecture

Phase 1 establishes the local Fastify service and React application shell. The SQLite-backed domain modules and production data model will be implemented in later phases.

Key constraints:

- Bind to loopback by default.
- Keep application files and data on separate paths.
- Make no outbound network calls.
- Run production from prebuilt files with bundled Node.js.
