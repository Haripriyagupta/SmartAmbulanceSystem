# Smart Ambulance System (RapidAid — Indore)

GPS-based, real-time emergency response and coordination platform connecting **Patients**, **Ambulance Drivers**, **Hospitals**, and **Administrators** in Indore, Madhya Pradesh.

> **Emergency Notice:** *If this is a life-threatening emergency, also call 112 / 108.* RapidAid is a prototype coordination platform and does not replace official emergency services.

## Architecture & Tech Stack
- **Frontend**: React 18, Vite, Tailwind CSS, Leaflet.js + OpenStreetMap, Chart.js, Socket.IO Client
- **Backend**: Node.js, Express.js, Socket.IO, JWT + bcryptjs, Helmet, CORS, Rate Limiting
- **Database**: MySQL 8.0 (`mysql2`) with full relational schema ([schema.sql](file:///d:/Projects/sa/SmartAmbulanceSystem/database/schema.sql)), plus a zero-DB `DB_MODE=memory` mode for instant offline testing & demos
- **Routing & Geo**: OSRM road route/ETA lookup (with Haversine fallback), Browser Geolocation API (`watchPosition()`), and Overpass API hospital fetcher ([fetch-indore-hospitals.mjs](file:///d:/Projects/sa/SmartAmbulanceSystem/database/scripts/fetch-indore-hospitals.mjs))
- **Analytics**: Admin Chart.js dashboards + optional Python Pandas/Scikit-learn clustering ([demand_analysis.py](file:///d:/Projects/sa/SmartAmbulanceSystem/analytics/demand_analysis.py))

## Key Implemented Capabilities
1. **Four Role-Based Panels**:
   - **Patient (`USER`)**: Normal booking + 1-tap Emergency SOS, auto/manual Indore map pickup, Smart Emergency Assistance (BLS/ALS + ranked hospitals + fare estimate), live tracking, shareable family link (`/track/:token`), consent-gated medical summary, safe cancellation rules.
   - **Ambulance Driver (`DRIVER`)**: Authenticates via **Driving License Number + Password** (per project guide), Admin verification gate, Online/Offline switch, accept/reject offers with automatic cascade, live GPS (`watchPosition()` + indoor demo simulator), stage progression, and **Automated Ambulance Availability Management**.
   - **Hospital (`HOSPITAL`)**: Live ER/ICU/ventilator & trauma/cardiac/maternity/NICU availability updates with staff timestamp, incoming pre-arrival alerts (acknowledge/decline with auto-divert), and audited consent-gated medical summary viewer.
   - **Admin (`ADMIN`)**: Centralized live Indore map, Chart.js analytics, Driver & Hospital verification queues, request & complaint monitoring, and security audit logs.

## Quick Start (With a Coffee)

### Option A: Zero-DB Instant Demo (`DB_MODE=memory`)
```powershell
# 1. Install dependencies (one-time)
npm --prefix backend install
npm --prefix frontend install

# 2. Run backend in memory-demo mode
$env:DB_MODE="memory"
npm --prefix backend start

# 3. In a second terminal, run frontend
npm --prefix frontend run dev
```
Open `http://localhost:5173` and click any **Indore Demo Quick-Login** button (password `Demo@1234`).

### Option B: Full MySQL 8.0 Community Edition Setup
```powershell
mysql -u root -p < database/schema.sql
Copy-Item backend/.env.example backend/.env   # set DB_MODE=mysql and DB_PASSWORD
npm --prefix backend run seed
npm --prefix backend start
npm --prefix frontend run dev
```

## Running Tests
```powershell
npm --prefix backend test
```
