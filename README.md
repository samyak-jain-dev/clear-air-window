# Clear Air Window

**Clear Air Window** is a full-stack air-quality decision dashboard for campus cricket captains in Delhi NCR during winter smog. It combines official Indian CPCB NAQI calculations, transparent data provenance, interactive spatial AQI heatmaps, smart threshold/spike alerts, historical analytics, a weather-aware 24 to 48 hour ML forecasting pipeline, and an AI Captain's Briefing on an AWS serverless architecture.

---

## Core Capabilities

1. **Official Indian CPCB NAQI Classification (6 Bands):**
   - Calculates sub-indices from `PM2.5`, `PM10`, `NO2`, `SO2` (24-hour rolling averages) and `O3`, `CO` (8-hour rolling averages) using official CPCB breakpoints.
   - Maps to all 6 official Indian CPCB NAQI bands: `Good (0-50)`, `Satisfactory (51-100)`, `Moderate (101-200)`, `Poor (201-300)`, `Very Poor (301-400)`, and `Severe (401-500)`.
   - Explicitly labels values as `Indian CPCB NAQI (24h/8h rolling)`, `CPCB Estimate (hourly)`, or `US AQI (fallback)` when criteria are not met.
2. **Data Source Transparency:**
   - Distinguishes `Model-Based Estimate (Open-Meteo)` from `Physical Monitoring Station (WAQI)` and `Simulated Demo Scenario`. Never labels Open-Meteo grid estimates as physical sensors.
3. **Interactive Campus & Delhi NCR AQI Heatmap:**
   - Plots discrete spatial AQI intensity halos across 3 campus grounds and 6 surrounding Delhi NCR reference locations (Connaught Place, Dwarka, Rohini, Okhla, Noida Sec 62, Gurugram Cyber City) with clickable popups and an honest spatial-coverage notice.
4. **Smart Notifications & Alerts:**
   - Triggers alerts for configurable AQI threshold crossings, practice-slot safety flips (unsafe <-> safer), and rapid 2-hour pollution spikes, with strict cooldown deduplication, persistent history, and optional AWS SNS email delivery.
5. **Historical Air-Quality Analytics:**
   - Separates past historical observations from forecasts, supports 7-day daily and 14-day weekly views, compares campus grounds, charts time-of-day pollution patterns, identifies safest vs. most polluted periods, and configures DynamoDB retention to `90 days` (`READINGS_TTL_DAYS`).
6. **ML-Based AQI Forecasting (24 to 48 Hours):**
   - Trains an L2-regularized Ridge Autoregressive Diurnal model (`AR-24 + Weather & Fourier`) using historical AQI lags, PM2.5, temperature, humidity, wind speed, and cyclical time-of-day features.
   - Evaluates chronologically on held-out hours against both **Persistence (t-1h)** and **Seasonal Naive (t-24h)** baselines, reporting real MAE, RMSE, MAPE, R², and horizon-expanding 90% confidence intervals.
7. **AI Captain's Briefing:**
   - Generates structured JSON briefings via server-side Google AI Studio (`@google/genai` with multi-model failover, 8s timeout, SHA-256 caching, strict safety validation, and deterministic fallback).
8. **Hardened Backend API Security:**
   - Strict `ALLOWED_ORIGIN` CORS (no wildcard `*` in production), `zod` schema validation on requests and queries, 64 KB body size cap (`413`), per-IP sliding-window rate limiting (`429` + `Retry-After`) plus AWS API Gateway throttling, security headers, and structured JSON logging.

---

## Architecture

```text
[AWS EventBridge (rate 30 min)] --> [Lambda: ingestAirQuality] --> [Amazon DynamoDB (5 tables, 90d TTL)]
                                                |                                  |
                                                +--> [Optional AWS SNS Alerts]     |
                                                                                   v
[React + TypeScript on AWS Amplify] <--> [AWS API Gateway HTTP API (Throttled)] <--> [Lambda: dashboardApi]
```

**AWS Deployment Status:** **Configured (Not Yet Deployed).** All AWS SAM resources (`infra/template.yaml`) and Amplify build specs (`infra/amplify.yml`) are validated and ready to deploy, but no live AWS stack has been deployed from this environment because AWS account credentials are not configured here.

---

## Local Setup & Commands

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Optional Environment Variables
```bash
cp .env.example .env.local
```
- Live Open-Meteo air-quality & weather models work with **zero API keys**.
- Set `WAQI_API_TOKEN` for physical ground-station observations.
- Set `GEMINI_API_KEY` (server-side only) for Gemini-generated Captain's Briefings.
- Set `ALLOWED_ORIGIN=http://localhost:5173` locally (or your Amplify HTTPS origin in production).

### 3. Run Locally
```bash
# Terminal 1: Backend API (http://localhost:4000)
npm run dev:backend

# Terminal 2: Frontend Dashboard (http://localhost:5173)
npm run dev:frontend
```

### 4. Run All Tests & Production Builds
```bash
npm test
npm run build
```

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health, storage mode, and DynamoDB retention policy. |
| `GET` | `/api/dashboard?mode=live\|demo_stale\|demo_severe` | Evaluated grounds, CPCB NAQI provenance, confidence, weather, and practice recommendation. |
| `GET` | `/api/heatmap?mode=...` | Campus + Delhi NCR reference locations for spatial AQI heatmap visualization. |
| `GET` | `/api/forecast?groundId=...&horizon=24\|48&mode=...` | Trained 24-48h ML AQI forecast, 90% confidence intervals, backtest, and baseline comparisons. |
| `GET` | `/api/analytics?range=daily\|weekly&mode=...` | Historical-only daily/weekly trends, ground comparisons, and time-of-day patterns. |
| `GET` | `/api/alerts` | Alert history, unread count, and active preferences. |
| `PUT` | `/api/alerts/preferences` | Update AQI threshold, 2h spike delta, cooldown, and SNS email settings (Zod-validated). |
| `POST` | `/api/alerts/acknowledge` | Acknowledge a single alert or all unread alerts. |
| `POST` | `/api/refresh` | Manually re-fetch live data, recompute recommendations, and evaluate alerts. |
| `POST` | `/api/advisory` | Generate or refresh the structured AI Captain's Briefing (cached, deterministic fallback). |

---

## Deploying to AWS (SAM + Amplify)

1. Build and deploy backend via AWS SAM CLI:
   ```bash
   npm run build:backend
   sam build --template-file infra/template.yaml
   sam deploy --guided
   ```
   Pass your exact Amplify domain for `AllowedOrigin` (never `*`), and optional `WaqiApiToken` / `GeminiApiKey`.
2. Connect GitHub to **AWS Amplify Console** (`infra/amplify.yml`, `appRoot: frontend`) and set `VITE_API_BASE_URL` to the `ApiBaseUrl` CloudFormation output.
