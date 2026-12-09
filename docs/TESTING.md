# ReliefSwarm AI — Testing & Quality Guide

## Overview

ReliefSwarm AI uses **Vitest**, **Supertest**, **React Testing Library**, and **jsdom** to verify backend APIs, multi-agent orchestration, inventory math consistency, human approval safety gates, and frontend rendering.

---

## Running Tests

```bash
# Run full test suite
npm run test

# Watch mode during development
npm run test:watch
```

*(In Windows PowerShell with `Restricted` script execution policy, use `npm.cmd test`.)*

---

## Test Suites

| File | Scope | Coverage |
| :--- | :--- | :--- |
| `tests/health.test.js` | API Health & Agents | `GET /api/health` readiness payload, authenticated `GET /api/agents` 7-agent registry |
| `tests/errorHandling.test.js` | Security & Validation | 404 JSON envelope, 400 `VALIDATION_ERROR`, 400 `INVALID_JSON`, 403 `CORS_FORBIDDEN` |
| `tests/authAndSecurity.test.js` | Auth, RBAC & Rate Limit | `401` unauthenticated blocks, ignored `X-User-Role` spoofing, `ADMIN`/`OPERATOR`/`VIEWER` RBAC, dispatch approval authority, `429 RATE_LIMIT_EXCEEDED` |
| `tests/inventoryTransactions.test.js` | Atomic Inventory & Consistency | Atomic reserve/release/deduct, concurrent race safety, negative stock prevention, idempotency, Overview vs Inventory category total consistency |
| `tests/vehicleAllocation.test.js` | Vehicle Capacity & Suitability | Smallest sufficient vehicle selection, undersized rejection, unavailable/duplicate vehicle rejection, flood cut-off suitability |
| `tests/coordinatorAndDeliveries.test.js` | Swarm Locks & Delivery Safety | Idempotency replay, concurrent `RUNNING` cycle blocking, expired lease recovery, non-empty manifest & duplicate approval/completion protection |
| `tests/agentsAndGemini.test.js` | Phase 3 AI & Routing | Gemini deterministic fallback, blocked-road detour logic, `safetyVerified: false`, deterministic shortage math |
| `tests/floodWorkflow.test.js` | End-to-End Flood Flow | Flood simulation -> 7-agent cycle -> human approval gate (`403` before approval) -> reject stock release -> approve -> `in_transit` -> `delivered` -> zero inventory drift |
| `tests/frontend.test.jsx` | Frontend UI & Routes | App shell with `AuthProvider`, all 8 sidebar routes, Overview KPIs, Route Planning safety notice, Delivery human-approval banner, `LoadingState` & `ErrorState` |

---

## Security & Safety Checks Verified

1. **Human Approval Gate**: Unapproved deliveries return `403 HUMAN_APPROVAL_REQUIRED` if an attempt is made to mark them `in_transit` or `delivered`.
2. **Inventory Consistency**: Rejected deliveries immediately return reserved stock to `quantityAvailable`; delivered shipments consume `quantityReserved` without double-counting.
3. **LLM Guardrails**: Gemini calls use timeouts, strict JSON parsing, schema validation, and deterministic fallback—LLMs never directly mutate inventory or bypass dispatch approval.
4. **Route Safety**: Simulated routes explicitly set `isSimulated: true` and `safetyVerified: false` so unverified corridors are never presented as verified safe.
5. **Credential Isolation**: API responses never include `GEMINI_API_KEY`, `FIREBASE_PRIVATE_KEY`, or `GOOGLE_MAPS_SERVER_API_KEY`.
