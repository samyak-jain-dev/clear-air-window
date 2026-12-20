# Clear Air Window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify the full-stack Clear Air Window web application (React/TypeScript/Tailwind/Recharts/Leaflet frontend, AWS Lambda/DynamoDB/EventBridge/API Gateway backend + local runner, AWS SAM & Amplify deployment configs, and README).

**Architecture:** A single monorepo containing `backend/` (TypeScript Node.js domain engine, Open-Meteo/WAQI API ingestion, DynamoDB + local JSON repository, AWS Lambda handlers, optional Gemini advisory with failover, and local HTTP server), `frontend/` (Vite + React + TypeScript + Tailwind + Recharts + Leaflet interactive dashboard with light/dark mode), and `infra/` (AWS SAM `template.yaml` and `amplify.yml`).

**Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Leaflet (`leaflet`), Node.js 22+, AWS SDK v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`), `@google/genai`, Vitest / Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-20-clear-air-window-design.md` and `DESIGN.md`

## Global Constraints
- Never present demo or fallback readings as live data; label Demo Mode explicitly everywhere shown.
- Never treat readings older than 180 minutes (`outdated`) as current.
- Never commit `.env` or `.env.local`; keep `GEMINI_API_KEY` and AWS credentials strictly server-side.
- Follow `antislop` during mode (R-01 to R-40, no em dashes, WCAG AA contrast verified, working light/dark toggle, mobile reflow, keyboard accessibility, real empty/loading/error states, click-through verification).
- Commit cleanly after each logical step so the user can review and push to GitHub easily.

## Review Focus
- **Outdated station with artificially low AQI:** Station A reports AQI 65 from 5 hours ago (`outdated`) while Station B reports AQI 118 from 15 minutes ago (`fresh`). Engine must NOT pick Station A as the safest current ground; it must flag Station A as outdated and explain why Station B won.
- **Distant fresh station vs. nearby station:** Station C is 11 km away (`distant`) with AQI 95 while Station D is 1.2 km away (`nearby`) with AQI 108. Confidence penalty must surface the distance uncertainty and prefer the nearby reliable ground.
- **Missing / partial API reading:** A station returns `null` PM10 or fails to respond. App must render a graceful missing-data state for that ground without crashing the dashboard.
- **Severe winter smog across all windows:** All grounds and time slots exceed AQI 200 (Very Poor / Severe). Recommendation must set `unsuitable = true` and advise cancelling or moving practice indoors instead of encouraging outdoor play.
- **Upstream API offline / timeout:** When Open-Meteo is unreachable or returns HTTP 500, backend must return a clear error or allow switching to clearly labelled Demo Mode without pretending demo readings are live.

---

### Task 1: Workspace Initialization, Git Setup, and Environment Hygiene

**Files:**
- Create: `.gitignore`
- Create: `.env.example`
- Create: `package.json` (root convenience scripts)

**Interfaces:**
- Produces: Root scripts `npm run dev`, `npm run test`, `npm run build` delegating to `backend/` and `frontend/`.

- [ ] **Step 1: Initialize Git repository and create `.gitignore` and `.env.example`**
  - `.gitignore` excludes `node_modules/`, `dist/`, `.env`, `.env.local`, `.env.*` (except `.env.example`), `.aws-sam/`, `backend/.local-data/`.
  - `.env.example` documents `DATA_STORE_MODE`, `AWS_REGION`, `WAQI_API_TOKEN`, `OPENAQ_API_KEY`, `GEMINI_API_KEY`, `VITE_API_BASE_URL`.
- [ ] **Step 2: Create root `package.json` with helper scripts**
- [ ] **Step 3: Verify git status excludes secrets and commit initial scaffold**

---

### Task 2: Backend Domain Engine (Distance, Freshness, Confidence, Window Recommendations) with TDD

**Files:**
- Create: `backend/package.json`
- Create: `backend/tsconfig.json`
- Create: `backend/src/types.ts`
- Create: `backend/src/domain/scoring.ts`
- Create: `backend/src/domain/scoring.test.ts`

**Interfaces:**
- Produces:
  - `calculateDistanceKm(a: Coordinates, b: Coordinates): number`
  - `classifyAqi(aqi: number): AqiCategory`
  - `classifyProximity(distanceKm: number): ProximityLevel`
  - `classifyFreshness(reportedAtIso: string | null, nowIso: string): FreshnessAssessment`
  - `computeConfidence(proximity: ProximityLevel, freshness: FreshnessStatus): ConfidenceLevel`
  - `evaluateGroundsAndWindows(grounds: CricketGround[], stations: MonitoringStation[], readingsByStation: Record<string, StationReadingBundle>, nowIso: string): DashboardEvaluation`

- [ ] **Step 1: Scaffold `backend/package.json` and install dependencies (`typescript`, `tsx`, `vitest`, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@google/genai`, `dotenv`)**
- [ ] **Step 2: Write failing tests in `backend/src/domain/scoring.test.ts`** covering Haversine distance, 5 AQI bands, outdated-low-AQI rejection, distant-vs-nearby penalty, missing reading handling, and severe-smog lockout (`unsuitable = true`).
- [ ] **Step 3: Run `npm --prefix backend test` and confirm tests fail before implementation**
- [ ] **Step 4: Implement `backend/src/types.ts` and `backend/src/domain/scoring.ts`**
- [ ] **Step 5: Run `npm --prefix backend test` and confirm all tests pass**
- [ ] **Step 6: Commit domain engine and tests**

---

### Task 3: Data Providers, Demo Scenarios, DynamoDB + Local Store, and AWS Lambda Handlers

**Files:**
- Create: `backend/src/data/delhiCampus.ts` (3 real Delhi NCR grounds & monitoring stations + clearly labelled demo scenarios)
- Create: `backend/src/services/airQualityClient.ts` (Open-Meteo Air Quality API client + optional WAQI station client + validation)
- Create: `backend/src/services/repository.ts` (`AirQualityRepository` interface with `DynamoDbRepository` and `LocalJsonRepository`)
- Create: `backend/src/services/advisoryService.ts` (Google AI Studio `@google/genai` Captain's Briefing with multi-model failover `gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-4-argon` -> `gemini-4-neon`, graceful fallback if key missing)
- Create: `backend/src/handlers/ingestAirQuality.ts` (EventBridge scheduled Lambda handler)
- Create: `backend/src/handlers/dashboardApi.ts` (API Gateway HTTP API Lambda handler for `GET /api/dashboard`, `POST /api/refresh`, `POST /api/advisory`, `GET /api/health`)
- Create: `backend/src/localServer.ts` (Local Node HTTP server invoking `dashboardApi` directly on port 4000)
- Create: `backend/src/handlers/dashboardApi.test.ts`

**Interfaces:**
- Consumes: `evaluateGroundsAndWindows` from `backend/src/domain/scoring.ts`
- Produces:
  - `GET /api/dashboard?mode=live|demo_stale|demo_severe` -> `DashboardResponse`
  - `POST /api/refresh` -> triggers `ingestAirQuality` and returns fresh `DashboardResponse`
  - `POST /api/advisory` -> `{ advisory: string; modelUsed: string; source: 'gemini' | 'deterministic' }`

- [ ] **Step 1: Implement `delhiCampus.ts`, `airQualityClient.ts`, `repository.ts`, and `advisoryService.ts`**
- [ ] **Step 2: Implement `ingestAirQuality.ts`, `dashboardApi.ts`, and `localServer.ts`**
- [ ] **Step 3: Write integration tests in `backend/src/handlers/dashboardApi.test.ts`** testing demo modes, missing/stale handling, and health endpoint
- [ ] **Step 4: Run `npm --prefix backend test` and `npm --prefix backend run build`**
- [ ] **Step 5: Commit backend services and Lambda handlers**

---

### Task 4: AWS Infrastructure Configuration (SAM Template & Amplify Config)

**Files:**
- Create: `infra/template.yaml` (DynamoDB tables, EventBridge 30-min schedule, Lambda functions with least-privilege IAM policies, API Gateway HTTP API with CORS)
- Create: `infra/amplify.yml` (AWS Amplify build spec for `frontend/`)

- [ ] **Step 1: Write `infra/template.yaml` with all 4 DynamoDB tables, `IngestAirQualityFunction` (EventBridge rule `rate(30 minutes)`), and `DashboardApiFunction` (API Gateway HTTP API)**
- [ ] **Step 2: Write `infra/amplify.yml` configured for `frontend/` monorepo root**
- [ ] **Step 3: Validate YAML syntax using Node/Python check**
- [ ] **Step 4: Commit AWS infrastructure files**

---

### Task 5: Frontend Dashboard (React, TypeScript, Tailwind, Recharts, Leaflet)

**Files:**
- Create: `frontend/package.json`, `frontend/index.html`, `frontend/vite.config.ts`, `frontend/tsconfig.json`
- Create: `frontend/src/index.css` (DESIGN.md tokens, light/dark variables, cursor pointer base layer, focus-visible ring, reduced-motion support)
- Create: `frontend/src/types/dashboard.ts`
- Create: `frontend/src/lib/api.ts`, `frontend/src/lib/aqi.ts`
- Create: `frontend/src/hooks/useTheme.ts`, `frontend/src/hooks/useDashboard.ts`
- Create: `frontend/src/components/Header.tsx` (Wordmark, Data Source switcher: Live API / Demo: Stale vs Fresh / Demo: Severe Smog, Refresh button, Light/Dark theme toggle)
- Create: `frontend/src/components/SafetyBanner.tsx` (Clear warnings for Demo Mode, Unsuitable Air Quality, or Outdated Readings)
- Create: `frontend/src/components/RecommendationHero.tsx` (Best practice window + recommended ground + plain-English rationale + optional Captain's Briefing button)
- Create: `frontend/src/components/GroundComparisonGrid.tsx` (Interactive ground cards showing AQI, PM2.5, PM10, category badge, station name, distance km + nearby/distant label, last reported timestamp, freshness status, confidence indicator, and selection state)
- Create: `frontend/src/components/TrendChartSection.tsx` (Recharts hourly AQI & PM2.5 trend chart with practice-window highlights and ground selector)
- Create: `frontend/src/components/CampusMap.tsx` (Interactive Leaflet map showing cricket grounds, monitoring stations, connecting distance lines, and popups)
- Create: `frontend/src/components/TimeSlotsTable.tsx` (Comparison of all 4 practice windows across grounds with suitability indicators)
- Create: `frontend/src/App.tsx` (Full layout with loading, error, and empty states)

- [ ] **Step 1: Scaffold Vite + React + TypeScript + Tailwind + Recharts + Leaflet in `frontend/`**
- [ ] **Step 2: Configure `index.html` (`lang="en"`, DM Sans + IBM Plex Mono, Leaflet CSS) and `src/index.css` matching `DESIGN.md`**
- [ ] **Step 3: Build API client, AQI helpers, theme hook, and dashboard hook**
- [ ] **Step 4: Build all UI components strictly following `DESIGN.md` and `antislop` rules (WCAG AA contrast, 44px touch targets, keyboard navigation, no em dashes, no decorative bloat, real loading/empty/error states)**
- [ ] **Step 5: Run `npm --prefix frontend run build` and verify zero TypeScript/Vite errors**
- [ ] **Step 6: Commit frontend implementation**

---

### Task 6: Documentation, Live End-to-End Verification, and Antislop Delivery Gate

**Files:**
- Create: `README.md` (Architecture overview, glossary of AWS/domain concepts, local installation & run steps, API endpoints, DynamoDB schema, EventBridge schedule, AWS SAM & Amplify deployment guide, GitHub push instructions)

- [ ] **Step 1: Write comprehensive `README.md`**
- [ ] **Step 2: Run backend unit/integration tests and frontend production build**
- [ ] **Step 3: Start backend (`localhost:4000`) and frontend (`localhost:5173`) and perform live end-to-end verification (real API check, interactive click-through of every control, light/dark mode check, mobile/tablet/desktop viewport check, console error check)**
- [ ] **Step 4: Run complete `antislop` Delivery Gate + UI/Mobile/Human/Copywriting/Code checklists**
- [ ] **Step 5: Final commit and provide clear GitHub push commands + step-by-step explanation of everything built**
