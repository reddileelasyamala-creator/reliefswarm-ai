# ReliefSwarm AI — Firestore Database Design

This document defines the Cloud Firestore collections, document schemas, relationships, data types, and composite indexes for **ReliefSwarm AI**.

> **Storage Mode Note:** When Firebase Admin credentials or Cloud Run Application Default Credentials are configured, `server/src/services/dataStore.js` persists directly to Cloud Firestore. Otherwise, it operates in clearly labelled **Simulation Mode** (`isSimulated: true`).

---

## Entity Relationship Overview

```mermaid
erDiagram
    disasters ||--o{ affectedAreas : "impacts"
    affectedAreas ||--o{ reliefRequests : "submits"
    reliefRequests ||--o{ deliveries : "fulfilled_by"
    inventory ||--o{ deliveries : "supplies"
    vehicles ||--o{ deliveries : "transports"
    disasters ||--o{ routes : "plans_for"
    disasters ||--o{ agentLogs : "triggers"
    users ||--o{ reliefRequests : "reports_or_approves"
```

---

## Collections

### 1. `disasters`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique disaster identifier |
| `title` | `string` | Yes | Human-readable incident title |
| `type` | `string` | Yes | `flood` \| `earthquake` \| `cyclone` \| `wildfire` \| `landslide` \| `other` |
| `severity` | `string` | Yes | `low` \| `moderate` \| `high` \| `critical` |
| `status` | `string` | Yes | `monitoring` \| `active` \| `contained` \| `resolved` |
| `epicenter` | `map/geopoint` | Yes | `{ lat, lng }` coordinates |
| `radiusKm` | `number` | Yes | Estimated hazard radius in km |
| `source` | `string` | Yes | Detection source (`operator-console`, `flood-simulation`, etc.) |
| `isSimulated` | `boolean` | Yes | Distinguishes simulated scenarios from live records |
| `detectedAt` / `updatedAt` | `timestamp` | Yes | ISO/Firestore timestamps |

### 2. `affectedAreas`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique affected area identifier |
| `disasterId` | `string` | Yes | Reference to `disasters.id` |
| `name` | `string` | Yes | Shelter, ward, or zone name |
| `location` | `map/geopoint` | Yes | `{ lat, lng }` coordinates |
| `estimatedPopulation` | `number` | Yes | Estimated impacted population |
| `accessibilityStatus` | `string` | Yes | `accessible` \| `restricted` \| `cut-off` |
| `priorityScore` | `number` | Yes | Urgency score (`0`–`100`) |

### 3. `reliefRequests`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique request identifier |
| `disasterId` | `string` | Yes | Reference to `disasters.id` |
| `areaId` | `string` | Yes | Reference to `affectedAreas.id` |
| `areaName` | `string` | Yes | Denormalized zone name |
| `urgency` | `string` | Yes | `low` \| `medium` \| `high` \| `critical` |
| `status` | `string` | Yes | `pending` \| `assessed` \| `allocated` \| `in-transit` \| `fulfilled` \| `cancelled` |
| `estimatedPopulation` | `number` | Yes | Population covered by this request |
| `items` | `array<map>` | Yes | `[{ category, itemName, quantity, unit }]` |
| `aiPriorityRationale` | `string` | No | Swarm allocation explanation |

### 4. `inventory`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique SKU/depot record ID |
| `depotId` / `depotName` | `string` | Yes | Staging hub identifier and name |
| `depotLocation` | `map/geopoint` | Yes | `{ lat, lng }` coordinates |
| `itemName` | `string` | Yes | Supply item name |
| `category` | `string` | Yes | `food` \| `water` \| `medicine` \| `emergency_kits` \| `shelter` \| `power` \| `other` |
| `unit` | `string` | Yes | `packs`, `boxes`, `kits`, `units` |
| `quantityAvailable` | `number` | Yes | Unreserved available stock |
| `quantityReserved` | `number` | Yes | Reserved stock locked for pending/active deliveries |
| `reorderThreshold` | `number` | Yes | Low-stock shortage alert threshold |

### 5. `vehicles`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique vehicle identifier |
| `callSign` | `string` | Yes | Operational call sign (`SWARM-TRK-01`) |
| `vehicleType` | `string` | Yes | `truck` \| `van` \| `ambulance` \| `boat` \| `drone` \| `helicopter` |
| `capacityKg` | `number` | Yes | Maximum payload capacity in kg |
| `status` | `string` | Yes | `available` \| `assigned` \| `en-route` \| `maintenance` \| `offline` |
| `currentLocation` | `map/geopoint` | Yes | Last known `{ lat, lng }` |
| `homeDepotId` | `string` | Yes | Base staging depot ID |
| `assignedDeliveryId` | `string` | No | Active delivery reference |

### 6. `deliveries`
| Field | Firestore Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Yes | Unique delivery ID |
| `disasterId` / `requestId` / `areaId` | `string` | Yes | Linked disaster, request, and target zone |
| `vehicleId` / `vehicleCallSign` | `string` | No | Assigned vehicle |
| `manifest` | `array<map>` | Yes | `[{ inventoryId, depotId, itemName, category, unit, quantity }]` |
| `routeSummary` | `map` | No | Recommended simulated route & safety notice |
| `allocationExplanation` | `string` | Yes | Plain-English explanation shown during human approval |
| `status` | `string` | Yes | `pending` \| `approved` \| `assigned` \| `in_transit` \| `delivered` \| `rejected` |
| `approvalStatus` | `string` | Yes | `pending` \| `approved` \| `rejected` |
| `approvalNote` | `string` | No | Operator decision note |

### 7. `routes` & `blockedRoads`
- **`routes`**: Stores computed route comparisons (`recommendedRoute`, `alternatives[]`, `avoidedBlockedRoads[]`, `isSimulated: true`, `safetyVerified: false`).
- **`blockedRoads`**: Stores reported impassable segments (`name`, `reason`, `start`, `end`, `severity`, `verified`).

### 8. `agentLogs` & `users`
- **`agentLogs`**: Immutable audit trail of agent and human-operator decisions (`cycleId`, `disasterId`, `agentId`, `agentName`, `eventType`, `summary`, `decisionMode`, `status`, `createdAt`).
- **`users`**: Authorized coordinators, warehouse managers, and fleet drivers (`id`, `displayName`, `email`, `role`, `active`).

---

## Planned Firestore Composite Indexes

1. `disasters`: `(status ASC, severity DESC, updatedAt DESC)`
2. `affectedAreas`: `(disasterId ASC, priorityScore DESC)`
3. `reliefRequests`: `(disasterId ASC, status ASC, urgency DESC, createdAt ASC)`
4. `inventory`: `(category ASC, quantityAvailable DESC)`
5. `vehicles`: `(status ASC, vehicleType ASC, capacityKg DESC)`
6. `deliveries`: `(disasterId ASC, status ASC, createdAt DESC)`
7. `agentLogs`: `(disasterId ASC, createdAt DESC)`
