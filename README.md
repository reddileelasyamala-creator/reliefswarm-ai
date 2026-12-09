# ReliefSwarm AI

**Autonomous Emergency Response and Supply Chain Logistics Swarm**  
Built for **PromptWars × NIAT Aurora**.

---

## Problem Statement

During disasters such as floods, earthquakes, and cyclones, relief operations frequently stall due to fragmented information: hazard alerts arrive separately from shelter SOS requests, warehouse stock visibility lags behind demand, and static routing sends convoys into flooded or blocked corridors. Manual coordination alone cannot scale rapidly enough when minutes matter.

## Objectives

1. **Unify Command & Telemetry**: Provide a real-time dashboard for disasters, affected zones, relief requests, warehouse inventory, fleet readiness, routes, and deliveries.
2. **Coordinate 7 Specialized AI Agents**: Orchestrate hazard assessment, needs prioritization, stock matching, detour routing, vehicle allocation, and tracking through a Coordinator Agent with full audit logs.
3. **Enforce Safety & Human Oversight**: Use Gemini strictly for structured advisory JSON analysis with deterministic fallbacks, explicitly label simulated routes as unverified, and require **human approval** before dispatch.
4. **Deploy Cleanly on Google Cloud Run**: Package the React frontend and Express API into a single production Docker container.

---

## Technology Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, React Router, Lucide Icons
- **Backend**: Node.js, Express 5, Helmet, CORS
- **Database**: Firebase Firestore (`firebase-admin` server-side) with automatic Simulation Mode fallback when unconfigured
- **AI & Geospatial**: Google Gemini API (`@google/genai`), Google Maps Platform
- **Testing**: Vitest, Supertest, React Testing Library, jsdom
- **Deployment**: Docker, Google Cloud Run

---

## Documentation

- [System & Multi-Agent Architecture](docs/ARCHITECTURE.md)
- [Firestore Database Schema](docs/DATABASE.md)
- [REST API Specification](docs/API.md)
- [Testing & Quality Guide](docs/TESTING.md)

---

## Installation Instructions

### Prerequisites
- Node.js 20+ (verified on Node.js 24)
- npm 10+

### Setup
```bash
git clone https://github.com/reddileelasyamala-creator/reliefswarm-ai.git
cd reliefswarm-ai
npm install
```

---

## Environment Setup

Copy `.env.example` to `.env` (never commit `.env` or credential files):

```bash
cp .env.example .env
```

| Variable | Side | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | Server | `development`, `test`, or `production` |
| `PORT` | Server | HTTP port (`8080` default; injected by Cloud Run) |
| `CLIENT_ORIGIN` | Server | Allowed CORS origin(s), e.g., `http://localhost:5173` (or your Cloud Run URL) |
| `AUTH_SECRET` | Server | Secret used to sign/verify session JWTs (required in production) |
| `ADMIN_BOOTSTRAP_TOKEN` | Server | One-time token authorizing `POST /api/auth/bootstrap-admin` |
| `BOOTSTRAP_ADMIN_EMAIL` | Server | Optional initial admin email created on boot if no admin exists |
| `BOOTSTRAP_ADMIN_PASSWORD` | Server | Optional initial admin password (min 8 chars; never hardcoded) |
| `GEMINI_API_KEY` | Server | Google Gemini API key (kept strictly server-side) |
| `GEMINI_MODEL` | Server | Gemini model name (default `gemini-2.5-flash`) |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Server | Local path to Firebase Admin JSON (leave empty on Cloud Run to use ADC) |
| `FIREBASE_PROJECT_ID` | Server | Firebase / GCP project ID |
| `FIREBASE_CLIENT_EMAIL` | Server | Optional inline service account email |
| `FIREBASE_PRIVATE_KEY` | Server | Optional inline service account private key |
| `GOOGLE_MAPS_SERVER_API_KEY` | Server | Server-side Maps key (IP/API restricted in GCP) |
| `VITE_GOOGLE_MAPS_API_KEY` | Client | Browser Maps key (HTTP-referrer restricted in GCP) |
| `VITE_API_BASE_URL` | Client | `http://localhost:8080/api` in dev; omit in single-container production |

### Google Maps Key Restrictions (Production Security)
1. Restrict `VITE_GOOGLE_MAPS_API_KEY` in Google Cloud Console using **HTTP referrers** (`https://your-cloud-run-url/*`, `http://localhost:5173/*`) and limit to **Maps JavaScript API**.
2. Restrict `GOOGLE_MAPS_SERVER_API_KEY` by server/API scope (Routes / Geocoding) and never expose it to the browser.

---

## Development & Build Commands

```bash
# Start both backend (8080) and frontend (5173)
npm run dev

# Start individually
npm run dev:server
npm run dev:client

# Build frontend for production
npm run build

# Start unified production server (serves API + client/dist)
npm start

# Run full test suite
npm test
```

*(Note: on Windows PowerShell with `Restricted` execution policy, invoke `npm.cmd` instead of `npm`.)*

---

## Google Cloud Run Deployment

The root `Dockerfile` builds `client/dist` and serves both the SPA and `/api/*` from Express listening on `process.env.PORT`.

```bash
# Build & deploy to Cloud Run (when ready)
gcloud run deploy reliefswarm-ai \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,GEMINI_MODEL=gemini-2.5-flash
```

Attach secrets (`GEMINI_API_KEY`, `GOOGLE_MAPS_SERVER_API_KEY`, `CLIENT_ORIGIN`) via Google Secret Manager or Cloud Run environment variables, and grant the Cloud Run runtime service account the **Cloud Datastore User** (`roles/datastore.user`) IAM role for Firestore ADC access.
