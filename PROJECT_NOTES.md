# Smart Ambulance System (RapidAid — Indore) — Project Notes & Decision Log

> **Status**: Working Prototype Ready (`DB_MODE=memory` tested end-to-end; MySQL 8.0 schema + store + seeder ready for local MySQL)  
> **Primary Stack**: React 18 + Vite + Tailwind CSS · Node.js + Express.js · MySQL 8.0 (`mysql2`) · Socket.IO · Leaflet.js + OpenStreetMap · OSRM · Overpass API · Chart.js · JWT + bcryptjs

---

## Architectural Decisions (Made & Documented)

1. **MySQL 8.0 as Primary Database (over MongoDB in Phase 1 PDF)**
   - **Why**: Explicit requirement in the updated project specification (`MySQL Community Edition` + `MySQL Workbench`). Retained all relational integrity, RBAC, consent-gating, audit logging, and atomic locking principles from the RapidAid Phase 1 architecture PDF inside [database/schema.sql](database/schema.sql) and [backend/src/db/mysqlStore.js](backend/src/db/mysqlStore.js).
2. **Driver Authentication via Driving License Number + Password**
   - **Why**: Explicitly requested by the project guide ("use Driving License Number and Password instead of Date of Birth"). Normalized uppercase license number (`license_number`) is stored uniquely in `drivers`, with masked display (`MP09****1223`) for UI/logs.
3. **Privacy & Demo Data Integrity**
   - **Why**: No full Aadhaar numbers are collected or stored. Seeded Indore hospitals, ambulances, and simulated GPS tracks are explicitly flagged (`isDemoData`, `isSimulatedGps`), with a persistent `112 / 108` emergency notice banner across all panels.
4. **In-Process Express Integration Tests + Zero-DB Demo Mode (`DB_MODE=memory`)**
   - **Why**: Pure business logic and HTTP/RBAC/state-machine flows are verified in [backend/test/api.integration.test.js](backend/test/api.integration.test.js) using an in-process Node stream adapter so tests run reliably even where loopback sockets or MySQL services are unavailable.
5. **Overpass API + OSRM with Graceful Fallback**
   - **Why**: [database/scripts/fetch-indore-hospitals.mjs](database/scripts/fetch-indore-hospitals.mjs) fetches real Indore hospital coordinates via Overpass API, and [backend/src/services/routingService.js](backend/src/services/routingService.js) uses OSRM with a Haversine fallback when offline or rate-limited.

---

## What Finished & Verified

- [x] **Step 1**: Project structure, [database/schema.sql](database/schema.sql), [database/seed.sql](database/seed.sql), and [database/scripts/fetch-indore-hospitals.mjs](database/scripts/fetch-indore-hospitals.mjs).
- [x] **Step 2**: Express backend, JWT + bcryptjs auth, RBAC middleware, Driving License + Password driver login, 4 role route groups (`user`, `driver`, `hospital`, `admin`), and MySQL + Memory repositories.
- [x] **Step 3**: Smart Ambulance Allocation v1, Smart Hospital Recommendation v1, server-side trip state machine, consent-gated medical history with audit logging, Socket.IO real-time gateway, and **13/13 backend unit + integration tests passing** (`npm --prefix backend test`).
- [x] **Step 4**: React + Vite + Tailwind CSS frontend with all 4 role dashboards, Leaflet + OpenStreetMap live map, Chart.js admin analytics, and public family tracking page (`/track/:token`). **Production build passes** (`npm --prefix frontend run build`, 74 modules, zero errors/warnings).
- [x] **Step 5**: Optional Python demand hotspot clustering script ([analytics/demand_analysis.py](analytics/demand_analysis.py)) and git commit on `main`.

## What Was Not Run Live (Needs Local MySQL / Browser)

- **Live MySQL 8.0 execution (`schema.sql` + `npm --prefix backend run seed`)**: Port `3306` was unreachable from the sandbox, so `mysqlStore.js` was syntax-verified and matches the tested `memoryStore.js` repository interface, while live execution against your local MySQL 8.0 service remains to be run on your machine.
- **Overpass API live fetch & live browser Socket.IO/Leaflet check**: Requires running the dev servers outside the sandbox and opening `http://localhost:5173`.

---

## Coffee-Ready Quick Start (Start Here!)

1. **Instant Zero-DB Run** (fastest way to click through all 4 panels right now):
   ```powershell
   $env:DB_MODE="memory"
   npm --prefix backend start
   ```
   In a second terminal:
   ```powershell
   npm --prefix frontend run dev
   ```
   Open `http://localhost:5173` and use the **Indore Demo Quick-Login** buttons (password `Demo@1234`):
   - Patient: `patient@rapidaid.demo`
   - Driver (ALS): License `MP0920200011223`
   - Hospital (CARE CHL): `carechl@rapidaid.demo`
   - Admin: `admin@rapidaid.demo`

2. **Connect to Local MySQL 8.0**:
   ```powershell
   mysql -u root -p < database/schema.sql
   Copy-Item backend/.env.example backend/.env
   # Edit backend/.env -> set DB_MODE=mysql and your DB_PASSWORD
   npm --prefix backend run seed
   npm --prefix backend start
   ```
