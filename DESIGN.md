# Clear Air Window Design Direction

Reading this as: field-decision dashboard for a campus cricket captain in Delhi NCR during winter smog, in an editorial match-day report style, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Dials
- Dial: ENERGY 2 / RHYTHM 2 / MOTION 1
- ENERGY 2: Clear typographic contrast between the captain's primary recommendation and supporting station data without decorative flash.
- RHYTHM 2: Asymmetric top decision brief (recommended window + captain advisory), followed by a 3-ground comparison grid, followed by a split map + 24-hour trend analysis section, followed by a compact station freshness ledger.
- MOTION 1: Hover, active, and focus transitions only. No looping animations, no pulsing dots, no floating cards.

## Brand Identity & Logo
- Wordmark: `Clear Air Window` set in `DM Sans` 700 with a subtle subtitle `Delhi NCR Campus Practice Advisory`. No assumed graphic logo (R-23).
- Identity motif: Crisp hairline rules (`1px solid`) paired with tabular `IBM Plex Mono` readings and explicit distance/freshness trust meters on every ground card.

## Palette (WCAG AA Verified)
Core palette (2 neutrals + 1 turf-green accent, with semantic AQI severity bands):

### Light Mode (Warm Chalk Paper)
- Canvas background: `#F7F6F2`
- Surface card: `#FFFFFF`
- Subtle surface: `#EFECE4`
- Border: `#D6D3C9`
- Primary ink: `#14211D` (15.35:1 on `#F7F6F2`)
- Secondary ink: `#47544F` (7.33:1 on `#F7F6F2`)
- Deliberate accent (Turf Green): `#165B43` (7.44:1 on `#F7F6F2`; `#FFFFFF` on `#165B43` is 8.04:1)

### Dark Mode (Deep Twilight Slate)
- Canvas background: `#0F1614`
- Surface card: `#16201D`
- Subtle surface: `#1E2B27`
- Border: `#2E403A`
- Primary ink: `#EEF3F0` (16.34:1 on `#0F1614`)
- Secondary ink: `#A9B8B1` (8.89:1 on `#0F1614`)
- Deliberate accent (Mint Turf): `#52D1A0` (`#0F1614` on `#52D1A0` is 9.59:1; `#6EE0B4` text on `#0F1614` is 11.34:1)

### Semantic AQI Category Bands (Light / Dark)
- Good (0 to 50): `#0F5132` on `#E6F4EC` (8.25:1) / `#7CE3B4` on `#132A20` (9.79:1)
- Moderate (51 to 100): `#6E4B00` on `#FEF6DC` (7.28:1) / `#F7D06B` on `#2B2310` (10.51:1)
- Poor (101 to 200): `#8C3D00` on `#FFF0E2` (6.76:1) / `#FFB070` on `#2F1B0E` (9.11:1)
- Very Poor (201 to 300): `#8F1D24` on `#FDECEC` (7.76:1) / `#FF949B` on `#331417` (7.95:1)
- Severe (301+): `#5C1436` on `#F9E6F0` (10.95:1) / `#F4A3CB` on `#2E1222` (8.93:1)

## Typography
- UI and headings: `DM Sans` (clean humanist readability outdoors on mobile and laptop screens; avoids default Inter/Geist).
- Numeric telemetry (AQI, PM2.5, PM10, km, timestamps): `IBM Plex Mono` with `font-variant-numeric: tabular-nums` so numbers align cleanly across ground cards and time slots.

## Key Design Decisions (R-31)
- Warm chalk canvas (`#F7F6F2`): Reduces morning glare when a captain checks the app outdoors before 7:00 AM practice, while dark mode supports pre-dawn checks.
- Turf green accent (`#165B43` / `#52D1A0`): Ties directly to cricket outfield identity and is reserved strictly for the recommended ground/window and primary controls.
- Single focal point per viewport: The top Decision Verdict card answers "Where and when should we practice today?" immediately above the fold, before detailed charts and maps.
- Asymmetric ground comparison: The recommended ground gets primary visual weight and an explicit explanation panel; secondary grounds display their exact penalty reasons (stale reading, distant sensor, or high PM2.5).
- Radius hierarchy: `12px` on major cards, `8px` on buttons and inputs, `4px` on data tags. Never pill-shaping everything.
- Elevation: Flat borders by default; subtle shadow reserved only for the primary Decision Verdict card and interactive map popups.
