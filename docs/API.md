# ReliefSwarm AI — API Documentation

Base URL (local development): `http://localhost:8080/api`  
Base URL (production): `/api`

All responses include `storageMode` (`"firestore"` or `"simulation"`) where applicable and follow a consistent JSON envelope:

```json
{
  "success": true,
  "storageMode": "simulation",
  "data": {}
}
```

Error responses use a centralized structure (stack traces are never exposed in production):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [
      { "field": "body.title", "message": "title is required." }
    ]
  }
}
```

---

## 0. Authentication & User Management (`/api/auth`, `/api/users`)

All operational endpoints (except `GET /api/health`, `POST /api/auth/login`, `POST /api/auth/bootstrap-admin`, and `POST /api/auth/demo`) require `Authorization: Bearer <token>`. Roles (`ADMIN`, `OPERATOR`, `VIEWER`) are resolved strictly server-side.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate user with email & password |
| `POST` | `/api/auth/bootstrap-admin` | Public + `ADMIN_BOOTSTRAP_TOKEN` | One-time creation of the initial `ADMIN` when zero admins exist |
| `POST` | `/api/auth/demo` | Simulation mode only | Issues read-only `VIEWER` or `OPERATOR` demo token (never `ADMIN`) |
| `GET` | `/api/auth/me` | Authenticated | Returns verified user session & role |
| `GET` | `/api/users` | `ADMIN` | List users (password hashes stripped) |
| `POST` | `/api/users` | `ADMIN` | Create user (`ADMIN`, `OPERATOR`, `VIEWER`, optional `canApproveDispatches`) |
| `PATCH` | `/api/users/:id` | `ADMIN` | Update user role, dispatch approval authority, or active status |

---

## 1. System Health & Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Returns API liveness, `storageMode`, and integration readiness (`firestore`, `gemini`, `mapsServerConfigured`) |
| `GET` | `/api/overview` | Returns backend-derived KPIs, active disasters, affected areas, blocked roads, depots, vehicles, agent statuses, and recent activity logs |

---

## 2. Disaster Alerts (`/api/disasters`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/disasters` | List disasters along with `affectedAreas` and `blockedRoads` |
| `POST` | `/api/disasters` | Create a disaster event (`title`, `type`, `severity`, optional `affectedAreaName` & `estimatedPopulation`) |
| `PATCH` | `/api/disasters/:id` | Update disaster `severity`, `status`, or `radiusKm` |
| `POST` | `/api/disasters/:id/areas` | Add an affected area (`name`, `estimatedPopulation`, `accessibilityStatus`) |

---

## 3. Relief Requests (`/api/requests`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/requests` | List all relief requests with priority and item manifests |
| `POST` | `/api/requests` | Submit a new relief request (`areaId`, `urgency`, `items[]`, optional `estimatedPopulation`) |
| `PATCH` | `/api/requests/:id/status` | Update request lifecycle status (`pending`, `assessed`, `allocated`, `in-transit`, `fulfilled`, `cancelled`) |

---

## 4. Inventory (`/api/inventory`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/inventory` | List inventory SKUs, `shortageAlerts` (`quantityAvailable <= reorderThreshold`), and `depots` |
| `POST` | `/api/inventory` | Register a new supply item (`itemName`, `category`, `quantityAvailable`, `depotId`) |
| `PATCH` | `/api/inventory/:id` | Restock or adjust `quantityAvailable` (`addQuantity` or `quantityAvailable`, `reorderThreshold`) |

---

## 5. Fleet Management (`/api/fleet`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/fleet` | List vehicles with enriched `assignedDelivery` info and `depots` |
| `POST` | `/api/fleet` | Register a vehicle (`callSign`, `vehicleType`, `capacityKg`, `homeDepotId`) |
| `PATCH` | `/api/fleet/:id` | Update vehicle `status` or `currentLocation` |

---

## 6. Route Planning (`/api/routes`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/routes` | List planned route comparisons, `depots`, `affectedAreas`, and `blockedRoads` |
| `POST` | `/api/routes/plan` | Compute candidate routes (`originDepotId`, `destinationAreaId`) avoiding blocked roads; always marked `isSimulated: true`, `safetyVerified: false` |
| `POST` | `/api/routes/blocked-roads` | Report a blocked or hazardous road segment (`name`, `reason`, optional `start`/`end`) |

---

## 7. Deliveries & Human Approval (`/api/deliveries`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/deliveries` | List deliveries across `pending`, `approved`, `assigned`, `in_transit`, `delivered`, `rejected` |
| `POST` | `/api/deliveries` | Queue a manual delivery proposal in `pending` state |
| `POST` | `/api/deliveries/:id/approve` | **Human approval gate**: approves dispatch (`approved`/`assigned`), locks vehicle, updates request |
| `POST` | `/api/deliveries/:id/reject` | **Human rejection**: marks `rejected`, releases reserved inventory back to `quantityAvailable`, resets request to `pending` |
| `PATCH` | `/api/deliveries/:id/status` | Progress approved deliveries (`in_transit`, `delivered`); returns `403 HUMAN_APPROVAL_REQUIRED` if unapproved |

---

## 8. AI Agent Orchestration & Simulation

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/agents` | List all 7 agents with live status, last summary, decision mode, and recent `agentLogs` |
| `GET` | `/api/agents/logs` | Query full `agentLogs` audit stream |
| `POST` | `/api/agents/coordinate` | Execute the 7-agent Coordinator cycle for `disasterId` (or active disaster) |
| `POST` | `/api/simulation/flood` | Inject simulated Flood Emergency scenario and optionally run Coordinator swarm cycle |
| `POST` | `/api/simulation/reset` | Reset simulation store back to clean baseline (disabled when live Firestore is active) |
