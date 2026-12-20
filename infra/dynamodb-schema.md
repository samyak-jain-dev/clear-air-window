# Amazon DynamoDB Data Structure

Clear Air Window stores campus grounds, monitoring stations, historical readings, and practice recommendations across four on-demand (`PAY_PER_REQUEST`) DynamoDB tables defined in `infra/template.yaml`.

## 1. Grounds Table (`ClearAirGrounds`)
- **Partition Key (`PK`):** `groundId` (String)
- **Purpose:** Stores campus cricket ground locations, pitch type, and primary monitoring station link.
- **Example item:**
```json
{
  "groundId": "north-oval",
  "name": "North Campus Cricket Oval",
  "campusZone": "University Enclave, North Delhi",
  "pitchType": "Turf wicket (4 practice strips)",
  "coordinates": { "lat": 28.6889, "lon": 77.2116 },
  "primaryStationId": "station-du-north"
}
```

## 2. Stations Table (`ClearAirStations`)
- **Partition Key (`PK`):** `stationId` (String)
- **Purpose:** Stores monitoring station coordinates and data provider metadata.
- **Example item:**
```json
{
  "stationId": "station-du-north",
  "name": "Civil Lines / DU North Monitor",
  "provider": "Open-Meteo Air Quality",
  "coordinates": { "lat": 28.6814, "lon": 77.2208 }
}
```

## 3. Readings Table (`ClearAirReadings`)
- **Partition Key (`PK`):** `stationId` (String)
- **Sort Key (`SK`):** `timestamp` (ISO-8601 String)
- **TTL Attribute:** `ttl` (Unix epoch seconds; expires automatically after 7 days)
- **Access Pattern:** Query by `stationId` with `ScanIndexForward: false` and `Limit: 1` to retrieve the latest snapshot in `O(1)` time without scanning the table.
- **Example item:**
```json
{
  "stationId": "station-du-north",
  "timestamp": "2026-12-20T09:00:00+05:30",
  "current": {
    "stationId": "station-du-north",
    "reportedAt": "2026-12-20T09:00:00+05:30",
    "aqi": 152,
    "pm25": 84,
    "pm10": 146,
    "source": "Open-Meteo Air Quality API (Live)",
    "isDemo": false
  },
  "hourly": [],
  "ttl": 1798371000
}
```

## 4. Recommendations Table (`ClearAirRecommendations`)
- **Partition Key (`PK`):** `recommendationId` (String, e.g. `"latest-campus-window"`)
- **Sort Key (`SK`):** `generatedAt` (ISO-8601 String)
- **Purpose:** Audit log of each EventBridge-computed ground and time-slot verdict, confidence rating, and safety warnings.
