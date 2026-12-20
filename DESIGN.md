# Clear Air Window Design Direction (Obsidian Control Room)

Reading this as: air-quality operations dashboard for a Delhi NCR campus cricket captain, in a dark obsidian control-room layout inspired by the user-supplied Air Quality Dashboard reference, dial ENERGY 2 / RHYTHM 3 / MOTION 1.

## Dials
- Dial: ENERGY 2 / RHYTHM 3 / MOTION 1
- ENERGY 2: Crisp dark obsidian surfaces (`#0D0E11` / `#16181D`) paired with high-contrast tabular numerals and semantic AQI map badges.
- RHYTHM 3: Deliberate multi-band bento composition mirroring the reference: slim left navigation rail + top bar, Row 1 (8/4 map + Live AQI index card), Row 2 (5/4/3 environmental data + Index of The Day curve + Health tips), Row 3 (5/7 hourly forecast heatmap + cricket grounds watchlist), followed by the structured AI Captain's Briefing and full practice window table.
- MOTION 1: Crisp hover, active, and focus transitions plus subtle reduced-motion-safe briefing loading skeleton; zero endless pulsing dots or floating animations.

## Palette (WCAG AA Verified)
Dark mode is the default theme to match the user-provided visual reference; a working Light Mode toggle is built into both the left rail and mobile top bar.

### Dark Mode (Default: Matte Obsidian)
- App shell canvas: `#0D0E11`
- Card surface: `#16181D`
- Inner tile / hover surface: `#1E2128`
- Subtle card divider: `#262A32`
- Interactive control border: `#646D7C` (>3.2:1 vs `#16181D`, WCAG 1.4.11 compliant)
- Primary ink: `#F3F4F6` (16.14:1 on `#16181D`)
- Secondary ink: `#9CA3AF` (6.99:1 on `#16181D`)
- Deliberate accent (Emerald Signal): `#4ADE80` (10.19:1 on `#16181D`; `#0B0D10` ink on `#4ADE80` is 11.17:1)

### Light Mode (Crisp Daylight)
- App shell canvas: `#F3F4F6`
- Card surface: `#FFFFFF`
- Inner tile / subtle surface: `#EBEEF2`
- Subtle card divider: `#D8DCE3`
- Interactive control border: `#767F8D` (4.05:1 vs `#FFFFFF`)
- Primary ink: `#111317` (18.59:1 on `#FFFFFF`)
- Secondary ink: `#4B5563` (7.56:1 on `#FFFFFF`)
- Deliberate accent (Turf Green): `#156343` (`#FFFFFF` on `#156343` is 7.25:1)

### Semantic AQI Category Bands (Dark / Light)
- Good (0 to 50): `#86EFAC` on `#122B1E` (10.76:1) / `#0F5132` on `#E6F4EC` (8.25:1)
- Moderate (51 to 100): `#FDE047` on `#2C250E` (11.56:1) / `#6E4B00` on `#FEF6DC` (7.28:1)
- Poor (101 to 200): `#FDBA74` on `#331D0E` (9.41:1) / `#8C3D00` on `#FFF0E2` (6.76:1)
- Very Poor (201 to 300): `#FCA5A5` on `#361418` (8.71:1) / `#8F1D24` on `#FDECEC` (7.76:1)
- Severe (301+): `#F0ABFC` on `#321338` (9.28:1) / `#5C1436` on `#F9E6F0` (10.95:1)

## Typography
- UI and headings: `DM Sans`
- Numeric telemetry (AQI, PM2.5, PM10, wind, temperature, distances, timestamps): `IBM Plex Mono` with `tabular-nums`.

## Key Design Decisions (R-31)
- Slim left icon rail (`w-16` collapsed, `w-56` expanded): Matches the reference chrome while linking directly to real dashboard sections (`Overview`, `Briefing`, `Watchlist`, `Heatmap`, `Windows`) with working collapse and mobile sheet.
- Floating AQI map markers: Custom Leaflet `divIcon` pills display live numeric AQI right on the map with color + shape cues and dashed station distance connectors.
- Gradient-stroked Index of The Day chart: Uses an SVG gradient matching AQI severity progression (green -> yellow -> orange -> red) so captains read hourly shifts at a glance.
- Cell-grid Forecast Heatmap: Visualizes hourly smog intensity across all 3 grounds simultaneously without scrolling.
