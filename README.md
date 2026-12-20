# Clear Air Window

**Clear Air Window** is a full-stack web application that helps a campus cricket captain in Delhi NCR choose the safest ground and practice time window during winter smog.

Instead of blindly recommending whichever ground reports the lowest AQI, the application weighs three factors together:
1. **Air quality severity** (AQI, PM2.5, PM10 across Good, Moderate, Poor, Very Poor, and Severe bands).
2. **Monitoring-station distance** (real Haversine distance in km between each cricket ground and its linked sensor, classified as nearby, moderate distance, or distant).
3. **Data freshness** (minutes since the station last reported, explicitly flagging and excluding readings older than 3 hours so stale data is never treated as safe).

---

## Architecture Overview

```text
[AWS EventBridge: rate(30 minutes)]
                 |
                 v
   [AWS Lambda: ingestAirQuality]  <--- Fetches real Open-Meteo Air Quality API (+ optional WAQI)
                 |                      Validates readings, computes distance, freshness & risk scores
                 v
        [Amazon DynamoDB]
   - ClearAirGrounds         (PK: groundId)
   - ClearAirStations        (PK: stationId)
   - ClearAirReadings        (PK: stationId, SK: timestamp, 7-day TTL)
   - ClearAirRecommendations (PK: recommendationId, SK: generatedAt)
                 |
                 v
   [AWS Lambda: dashboardApi]  <--- Served via AWS API Gateway (HTTP API v2)
     - GET  /api/health
     - GET  /api/dashboard?mode=live|demo_stale|demo_severe
     - POST /api/refresh
     - POST /api/advisory           (Server-side Captain's Briefing via Google AI Studio / rules)
                 |
                 v
   [React + TypeScript Dashboard]  <--- Hosted on AWS Amplify
   (Tailwind CSS, Recharts, Leaflet / OpenStreetMap, Light & Dark Mode)
```

---

## Decision Scoring Rules

| Signal | Classification | Rule / Risk Penalty |
| --- | --- | --- |
| **AQI Category** | Good (0 to 50), Moderate (51 to 100), Poor (101 to 200), Very Poor (201 to 300), Severe (301+) | Windows above AQI 200 are marked unsuitable for outdoor cricket practice. |
| **Distance (Haversine km)** | Nearby (<= 3 km): `+0`, Moderate (3 to 7 km): `+18`, Distant (> 7 km): `+45` | Distant sensors receive a penalty to account for spatial smog variation. |
| **Data Freshness** | Fresh (<= 60 min): `+0`, Aging (61 to 180 min): `+25`, Outdated (> 180 min): `+120`, Missing: excluded | Outdated readings are flagged and excluded from reliable current recommendations. |
| **Data Confidence** | **High** (nearby + fresh), **Medium** (moderate + fresh OR nearby + aging), **Low** (distant, outdated, or missing) | Shown prominently on every ground card and time-window row. |

---

## Project Folder Structure

```text
clear-air-window/
├── frontend/                   # React 19 + Vite + TypeScript + Tailwind + Recharts + Leaflet
│   ├── src/
│   │   ├── components/         # Header, SafetyBanner, RecommendationHero, GroundComparisonGrid, TrendChartSection, CampusMap, TimeSlotsTable
│   │   ├── hooks/              # useDashboard, useTheme
│   │   ├── lib/                # api.ts, aqi.ts
│   │   └── types/              # dashboard.ts
│   └── package.json
├── backend/                    # Node.js 22+ AWS Lambda functions + local runner
│   ├── src/
│   │   ├── domain/             # scoring.ts, scoring.test.ts (Haversine, freshness, confidence, windows)
│   │   ├── services/           # airQualityClient.ts, repository.ts (DynamoDB + local JSON), advisoryService.ts
│   │   ├── handlers/           # ingestAirQuality.ts, dashboardApi.ts, dashboardApi.test.ts
│   │   ├── data/               # delhiCampus.ts (3 Delhi NCR grounds + labelled demo scenarios)
│   │   └── localServer.ts      # Local HTTP wrapper executing the exact Lambda handler on port 4000
│   └── package.json
├── infra/                      # AWS Cloud deployment files
│   ├── template.yaml           # AWS SAM template (EventBridge, Lambda, API Gateway, 4 DynamoDB tables)
│   ├── amplify.yml             # AWS Amplify monorepo build spec for frontend/
│   └── dynamodb-schema.md      # DynamoDB key & access pattern reference
├── DESIGN.md                   # Verified light/dark WCAG AA design tokens and typography direction
├── .env.example                # Environment variable template (secrets are never committed)
└── package.json                # Root workspace scripts
```

---

## Local Setup and Execution

### Prerequisites
- Node.js `v20+` (tested with Node `v26.14.0` and npm `11.21.3`)
- Git

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables (Optional)
Copy `.env.example` to `.env.local` (git-ignored):
```bash
cp .env.example .env.local
```
- **Live air-quality data works out of the box** using the free Open-Meteo Air Quality API (no API key required).
- Optionally set `WAQI_API_TOKEN` to enrich ground readings from WAQI stations.
- Optionally set `GEMINI_API_KEY` (Google AI Studio) server-side to power AI-drafted Captain's Practice Briefings with automatic model failover (`gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-4-argon` -> `gemini-4-neon`). Without it, the briefing falls back cleanly to the deterministic scoring summary.

### 3. Run the Backend & Frontend Locally
Open two terminals:

Terminal 1 (Backend Lambda local runner on `http://localhost:4000`):
```bash
npm run dev:backend
```

Terminal 2 (Frontend Vite dev server on `http://localhost:5173`):
```bash
npm run dev:frontend
```

Open `http://localhost:5173` in your browser. Use the header selector to switch between **Live API**, **Demo: Stale vs Fresh**, and **Demo: Severe Smog** (demo modes are always explicitly labelled and never disguised as live data).

### 4. Run Tests & Production Builds
```bash
npm run test:backend
npm run build
```

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns API health, storage mode (`local` or `dynamodb`), and server timestamp. |
| `GET` | `/api/dashboard?mode=live\|demo_stale\|demo_severe` | Returns evaluated grounds, sensor distances, freshness, confidence levels, hourly trends, practice time slots, and the recommended window. |
| `POST` | `/api/refresh` | Triggers immediate air-quality ingestion across all configured stations and recomputes recommendations. |
| `POST` | `/api/advisory` | Generates a concise Captain's Practice Briefing from the current evaluation using Google AI Studio (`@google/genai`) or deterministic fallback rules. |

---

## AWS Cloud Deployment

### 1. Deploy Backend (EventBridge, Lambda, API Gateway, DynamoDB) with AWS SAM
Prerequisites: [AWS CLI](https://docs.aws.amazon.com/cli/) configured (`aws configure`) and [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
npm run build:backend
sam build --template-file infra/template.yaml
sam deploy --guided
```

During `sam deploy --guided`:
- Pick a stack name (for example `clear-air-window`) and region (for example `ap-south-1` for Mumbai/India).
- Optionally supply `WaqiApiToken` and `GeminiApiKey` (protected via `NoEcho: true`).
- Copy the `ApiBaseUrl` printed in CloudFormation Outputs.

### 2. Deploy Frontend with AWS Amplify
1. Open the **AWS Amplify Console** -> **Create new app** -> connect your GitHub repository (`clear-air-window`) and branch (`main`).
2. Amplify detects the monorepo layout using `infra/amplify.yml` (`appRoot: frontend`, artifact `dist`).
3. Under **Environment variables** in Amplify, add:
   - `VITE_API_BASE_URL` = `<ApiBaseUrl from SAM deploy output>`
4. Deploy. Amplify will build and host the React dashboard over HTTPS with automatic CI/CD on every merge to `main`.

---

## Security Practices
- `.gitignore` excludes `.env`, `.env.local`, `.env.*`, `.aws-sam/`, and `backend/.local-data/`.
- `GEMINI_API_KEY`, `WAQI_API_TOKEN`, and AWS credentials stay strictly server-side inside Lambda / `.env.local` and are never exposed to `frontend/`.
- AWS SAM defines least-privilege `DynamoDBCrudPolicy` grants scoped only to the 4 Clear Air Window tables.
