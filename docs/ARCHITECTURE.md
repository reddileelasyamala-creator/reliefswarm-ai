# ReliefSwarm AI — System & Multi-Agent Architecture

## 1. High-Level Architecture

ReliefSwarm AI is structured as a single-deployable web application for Google Cloud Run:

- **Frontend (`client/`)**: React + Vite + Tailwind CSS operational console with 8 views and an interactive tactical map.
- **Backend (`server/`)**: Node.js + Express 5 REST API serving `/api/*` endpoints and (in production) the compiled React bundle from `client/dist`.
- **Dual Persistence Layer (`server/src/services/dataStore.js`)**: Uses **Cloud Firestore** via `firebase-admin` when credentials or Cloud Run ADC are configured, and automatically operates in a clearly labelled **Simulation Mode** (`storageMode: "simulation"`) when Firestore credentials are absent.
- **Advisory AI (`server/src/services/geminiService.js`)**: Invokes Google Gemini with strict `application/json` output, timeout protection (`5000ms`), schema validation, and deterministic fallback behavior.
- **Human-in-the-Loop Gate**: LLMs never autonomously approve dispatches or mutate stock math. All AI-proposed deliveries start as `pending` until explicitly approved by a human operator.

---

## 2. The Seven Swarm Agents

Each agent lives under `server/src/agents/` extending `BaseAgent`:

| Agent | Module | Primary Responsibility & Mode |
| :--- | :--- | :--- |
| **Disaster Monitoring Agent** | `disasterMonitoringAgent.js` | Classifies hazard severity and summarizes zone/blockage impact (Gemini advisory + deterministic fallback). |
| **Needs Assessment Agent** | `needsAssessmentAgent.js` | Scores and ranks pending requests by urgency, population, and accessibility (deterministic scoring + Gemini explanation fallback). |
| **Supply Management Agent** | `supplyManagementAgent.js` | Matches prioritized demand against warehouse inventory and flags shortages (100% deterministic math). |
| **Route Planning Agent** | `routePlanningAgent.js` | Computes direct vs elevated detour routes avoiding reported blocked roads; marks `isSimulated: true`, `safetyVerified: false`. |
| **Vehicle Allocation Agent** | `vehicleAllocationAgent.js` | Matches available fleet capacity against estimated payload weight without auto-dispatching. |
| **Delivery Tracking Agent** | `deliveryTrackingAgent.js` | Summarizes delivery lifecycle stages (`pending`, `approved`, `assigned`, `in_transit`, `delivered`, `rejected`). |
| **Coordinator Agent** | `coordinatorAgent.js` | Orchestrates agents 1–6 in sequence, persists `agentLogs`, reserves candidate stock, and queues deliveries for human approval. |

---

## 3. Inter-Agent Communication & Human Oversight Flow

```mermaid
flowchart LR
    DMA["1. Disaster Monitoring Agent"] --> NAA["2. Needs Assessment Agent"]
    NAA --> SMA["3. Supply Management Agent"]
    SMA --> RPA["4. Route Planning Agent"]
    RPA --> VAA["5. Vehicle Allocation Agent"]
    VAA --> CO["7. Coordinator Agent"]
    CO -->|"Queues status=pending"| GATE{{"Human Operator Approval"}}
    GATE -->|"Approve"| DTA["6. Delivery Tracking Agent<br/>(assigned -> in_transit -> delivered)"]
    GATE -->|"Reject"| REL["Release Reserved Inventory<br/>& Reset Request"]
```
