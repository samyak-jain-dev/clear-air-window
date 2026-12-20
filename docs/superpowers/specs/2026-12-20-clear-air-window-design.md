# Clear Air Window Design Specification

## 1. Intent and Purpose
Clear Air Window helps a Delhi NCR campus cricket captain pick the safest available cricket ground and practice time window during winter smog. Rather than naively sorting by lowest AQI, the application combines air quality severity (AQI, PM2.5, PM10), distance between each ground and its linked monitoring station, and reading freshness (age since last station report) into an explicit confidence-weighted recommendation.

## 2. Goals, Non-Goals, and Anti-Goals
- **Goals:**
  - Compare 3 realistic Delhi NCR campus cricket grounds paired with monitoring stations at varying distances and freshness levels.
  - Display real air-quality readings from Open-Meteo Air Quality API (no key required) and optional WAQI / OpenAQ APIs when keys are configured.
  - Provide an explicitly labelled Demo Scenario Mode (e.g., "Stale Nearby vs. Fresh Distant" and "Severe Winter Smog Lockout") so users and evaluators can test edge cases without ever presenting demo data as live readings.
  - Calculate Haversine distance (km), classify proximity (`nearby` <= 3 km, `moderate` 3 to 7 km, `distant` > 7 km), evaluate freshness (`fresh` <= 60 min, `aging` 61 to 180 min, `outdated` > 180 min), and compute a Data Confidence indicator (`High`, `Medium`, `Low`).
  - Recommend the best practice time slot (Morning 06:30 to 08:30, Mid-Morning 09:00 to 11:00, Afternoon 14:00 to 16:00, Late Afternoon 16:30 to 18:30) and ground, explaining the selection in plain English and displaying safety warnings when air quality is unsuitable (AQI > 200 or all readings outdated).
  - Deliver complete AWS architecture: EventBridge scheduled rule, Lambda ingestion and API handlers, DynamoDB tables, API Gateway HTTP API, AWS SAM `template.yaml`, and AWS Amplify `amplify.yml`.
  - Provide an optional server-side Captain's Practice Briefing powered by Google AI Studio (`@google/genai`) with multi-model failover (`gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-4-argon` -> `gemini-4-neon`), strictly keeping `GEMINI_API_KEY` server-side.
- **Non-Goals:**
  - User authentication or multi-tenant accounts (single campus captain tool).
  - Paid map tile subscriptions (uses OpenStreetMap + Leaflet).
- **Anti-Goals:**
  - Never treat an outdated reading (> 3 hours old) as current or recommend a ground solely because a stale reading looks artificially low.
  - Never present demo or fallback numbers as live station readings.
  - Never expose AWS keys or `GEMINI_API_KEY` to frontend bundles or commit `.env` files.

## 3. Approaches Considered
1. **AWS-Only Deployment First:** Requires provisioning an AWS account, IAM roles, and live DynamoDB tables before testing a single screen locally. Rejected because the user wants to run, verify, and push incrementally to GitHub right away.
2. **Frontend-Only Static App:** Fast to view, but lacks real AWS Lambda handlers, EventBridge ingestion, DynamoDB schema, and server-side API key security. Rejected because it misses the required AWS architecture.
3. **Monorepo with Shared AWS Lambda Handlers + Local Dev Server (Selected):** `backend/` contains production AWS Lambda handlers (`ingestAirQuality` for EventBridge, `dashboardApi` for API Gateway) backed by a repository interface supporting Amazon DynamoDB in AWS and a local JSON file store on `localhost`, plus `localServer.ts` invoking those exact handlers over HTTP. `frontend/` is a React + TypeScript + Tailwind + Recharts + Leaflet app ready for AWS Amplify. `infra/` contains AWS SAM `template.yaml` and `amplify.yml`.

## 4. Core Domain Model & Scoring Rules
- **Delhi NCR Campus Grounds (default configuration):**
  1. `north-oval` (North Campus Cricket Oval, 28.6889, 77.2116) linked to nearby monitoring station `station-du-north` (Civil Lines / DU North Station, ~1.1 km away).
  2. `hauz-khas-turf` (Hauz Khas South Turf, 28.5450, 77.1926) linked to station `station-rk-puram` (R.K. Puram Monitoring Station, ~3.4 km away).
  3. `yamuna-flats-ground` (East Campus Yamuna Practice Ground, 28.6512, 77.3150) linked to distant station `station-anand-vihar` (Anand Vihar / East Corridor Station, ~7.8 km away) or `station-patparganj`.
- **AQI Categories (5 required levels):**
  - `Good`: 0 to 50
  - `Moderate`: 51 to 100
  - `Poor`: 101 to 200
  - `Very Poor`: 201 to 300
  - `Severe`: 301+
- **Distance Classification (Haversine km):**
  - `nearby`: <= 3.0 km
  - `moderate`: > 3.0 km and <= 7.0 km
  - `distant`: > 7.0 km
- **Freshness Classification (minutes since `reportedAt`):**
  - `fresh`: <= 60 min
  - `aging`: 61 to 180 min
  - `outdated`: > 180 min (triggers warning; excluded from "reliable current" recommendation unless no fresh ground exists, in which case an explicit caution banner is shown).
  - `missing`: reading unavailable or null (handled gracefully without crashing).
- **Confidence Level (`High` | `Medium` | `Low`):**
  - `High`: `fresh` AND `nearby`
  - `Medium`: (`fresh` AND `moderate`) OR (`aging` AND `nearby`)
  - `Low`: `outdated`, `missing`, or `distant`
- **Suitability Score (lower risk score = safer choice):**
  - Base score = effective AQI.
  - Distance uncertainty penalty: `nearby` +0, `moderate` +18, `distant` +45.
  - Freshness penalty: `fresh` +0, `aging` +25, `outdated` +120 (prevents stale low readings from beating fresh nearby stations).
  - Practice recommendation flags `unsuitable: true` when the best available slot still has AQI > 200 (Very Poor / Severe) or when all readings are outdated/missing.

## 5. DynamoDB Data Structure (4 Logical Entities)
Defined in `infra/template.yaml`:
- `ClearAirGrounds` (PK: `groundId`): cricket ground metadata, coordinates, pitch type, linked station IDs.
- `ClearAirStations` (PK: `stationId`): monitoring station name, source provider, coordinates, last reported timestamp.
- `ClearAirReadings` (PK: `stationId`, SK: `timestamp`): historical and hourly forecast readings (`aqi`, `pm25`, `pm10`, `category`, `source`, `isDemo`, `ttl`).
- `ClearAirRecommendations` (PK: `recommendationId`, SK: `generatedAt`): computed ground/window verdicts, confidence scores, and rationale.

## 6. Visual Direction
Defined in `DESIGN.md`: Warm chalk paper light theme + deep twilight slate dark theme, turf green single deliberate accent, `DM Sans` + `IBM Plex Mono`, WCAG AA verified contrast ratios, mobile-first reflow across phone/tablet/desktop, zero decorative clutter.
