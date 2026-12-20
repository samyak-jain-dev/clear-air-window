import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { ThemeMode } from '../hooks/useTheme';
import { fetchHeatmap } from '../lib/api';
import { formatSpatialPointsSummary, formatTimestamp } from '../lib/aqi';
import type { AqiCategory, DataMode, GroundEvaluation, HeatmapResponse } from '../types/dashboard';

interface CampusMapProps {
  grounds: GroundEvaluation[];
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
  theme: ThemeMode;
  mode: DataMode;
}

function getPinBackground(category: AqiCategory | 'Unavailable', outdated: boolean): string {
  if (outdated) return '#52525b';
  switch (category) {
    case 'Good':
      return '#15803d';
    case 'Satisfactory':
      return '#4d7c0f';
    case 'Moderate':
      return '#a16207';
    case 'Poor':
    case 'Unhealthy for Sensitive Groups':
      return '#c2410c';
    case 'Very Poor':
    case 'Unhealthy':
    case 'Very Unhealthy':
      return '#b91c1c';
    case 'Severe':
    case 'Hazardous':
      return '#86198f';
    default:
      return '#3f3f46';
  }
}

export function CampusMap({
  grounds,
  selectedGroundId,
  onSelectGround,
  theme,
  mode,
}: CampusMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [heatmapEnabled, setHeatmapEnabled] = useState<boolean>(true);
  const [heatmapData, setHeatmapData] = useState<HeatmapResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchHeatmap(mode)
      .then((res) => {
        if (active) setHeatmapData(res);
      })
      .catch(() => {
        if (active) setHeatmapData(null);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.625, 77.22],
      zoom: 11,
      scrollWheelZoom: false,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl =
      theme === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    tileLayerRef.current = L.tileLayer(tileUrl, {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 18,
    }).addTo(map);
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // Plot discrete spatial AQI intensity circles around actually available coordinates (never fabricating continuous surfaces).
    if (heatmapEnabled && heatmapData) {
      for (const pt of heatmapData.points) {
        const latLng: L.LatLngExpression = [pt.coordinates.lat, pt.coordinates.lon];
        boundsPoints.push(latLng);
        const color = getPinBackground(pt.category, pt.aqi === null);
        const radiusMeters = pt.kind === 'campus_ground' ? 2400 : 2800;

        const halo = L.circle(latLng, {
          radius: radiusMeters,
          color,
          weight: 1,
          opacity: 0.45,
          fillColor: color,
          fillOpacity: 0.22,
        }).addTo(layerGroup);

        halo.bindPopup(
          `<strong>${pt.name}</strong> (${pt.area})<br/>AQI: <strong>${pt.aqi ?? 'N/A'}</strong> (${pt.category})<br/>PM2.5: ${pt.pm25 ?? 'N/A'} µg/m³ · PM10: ${pt.pm10 ?? 'N/A'} µg/m³<br/>Standard: ${pt.aqiStandardLabel}<br/>Source: ${pt.observationTypeLabel}<br/>Time: ${formatTimestamp(pt.reportedAt)}`,
        );

        if (pt.kind === 'ncr_reference') {
          const refIcon = L.divIcon({
            className: 'custom-ncr-marker',
            html: `<div class="aqi-map-pin" style="background:${color};opacity:0.9;font-size:10px;padding:3px 6px;">${pt.aqi ?? 'N/A'}</div>`,
            iconSize: [42, 22],
            iconAnchor: [21, 11],
          });
          L.marker(latLng, { icon: refIcon })
            .bindPopup(
              `<strong>${pt.name}</strong> (${pt.area})<br/>AQI: <strong>${pt.aqi ?? 'N/A'}</strong> (${pt.category})<br/>PM2.5: ${pt.pm25 ?? 'N/A'} µg/m³ · PM10: ${pt.pm10 ?? 'N/A'} µg/m³<br/>Type: ${pt.observationTypeLabel}<br/>Updated: ${formatTimestamp(pt.reportedAt)}`,
            )
            .addTo(layerGroup);
        }
      }
    }

    for (const item of grounds) {
      const isSelected = item.ground.groundId === selectedGroundId;
      const isOutdated =
        item.freshness.status === 'outdated' || item.freshness.status === 'missing';
      const groundLatLng: L.LatLngExpression = [
        item.ground.coordinates.lat,
        item.ground.coordinates.lon,
      ];
      const stationLatLng: L.LatLngExpression = [
        item.station.coordinates.lat,
        item.station.coordinates.lon,
      ];

      boundsPoints.push(groundLatLng, stationLatLng);

      const lineColor =
        item.proximity === 'nearby'
          ? '#4ade80'
          : item.proximity === 'moderate'
            ? '#f59e0b'
            : '#f87171';

      L.polyline([groundLatLng, stationLatLng], {
        color: lineColor,
        weight: isSelected ? 3 : 2,
        dashArray: item.proximity === 'distant' ? '6 6' : '3 4',
        opacity: isSelected ? 0.95 : 0.65,
      })
        .bindTooltip(`${item.distanceKm.toFixed(1)} km (${item.proximity})`)
        .addTo(layerGroup);

      const pinBg = getPinBackground(item.current.category, isOutdated);
      const aqiDisplay = item.current.aqi !== null ? String(item.current.aqi) : 'N/A';
      const statusSuffix = isOutdated ? ' OLD' : '';

      const groundIcon = L.divIcon({
        className: 'custom-aqi-marker',
        html: `<div class="aqi-map-pin ${isSelected ? 'is-selected' : ''}" style="background:${pinBg}">${aqiDisplay}${statusSuffix}</div>`,
        iconSize: [58, 26],
        iconAnchor: [29, 13],
      });

      const groundMarker = L.marker(groundLatLng, { icon: groundIcon }).addTo(layerGroup);
      groundMarker.on('click', () => onSelectGround(item.ground.groundId));
      groundMarker.bindPopup(
        `<strong>${item.ground.name}</strong><br/>${item.ground.campusZone}<br/>AQI: <strong>${aqiDisplay}</strong> (${item.current.category})<br/>Standard: ${item.current.aqiStandardLabel}<br/>PM2.5: ${item.current.pm25 ?? 'N/A'} µg/m³ · PM10: ${item.current.pm10 ?? 'N/A'} µg/m³<br/>Data type: ${item.current.observationTypeLabel}<br/>Distance: ${item.distanceKm.toFixed(1)} km (${item.proximity}) · ${item.freshness.label}`,
      );

      const stationIcon = L.divIcon({
        className: 'custom-station-marker',
        html: `<div class="station-map-dot" style="background:${isOutdated ? '#b91c1c' : '#2563eb'}">${isOutdated ? '!' : 'S'}</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const stationMarker = L.marker(stationLatLng, { icon: stationIcon }).addTo(layerGroup);
      stationMarker.bindPopup(
        `<strong>${item.station.name}</strong><br/>${item.current.observationTypeLabel}<br/>${item.distanceKm.toFixed(1)} km from ${item.ground.name}<br/>Freshness: ${item.freshness.label}`,
      );
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [32, 32], maxZoom: 12 });
    }
  }, [grounds, selectedGroundId, onSelectGround, heatmapEnabled, heatmapData]);

  return (
    <section
      id="campus-map-section"
      aria-label="Delhi NCR campus and regional AQI heatmap"
      className="dash-card relative overflow-hidden"
    >
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-[400] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {grounds.map((item) => {
            const active = item.ground.groundId === selectedGroundId;
            return (
              <button
                key={item.ground.groundId}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectGround(item.ground.groundId)}
                className={`pointer-events-auto min-h-[36px] rounded-lg border px-2.5 text-xs font-semibold backdrop-blur-sm transition-colors ${
                  active ? 'btn-primary border-transparent' : ''
                }`}
                style={
                  active
                    ? undefined
                    : {
                        backgroundColor: 'rgba(22, 24, 29, 0.88)',
                        borderColor: 'var(--border-strong)',
                        color: '#f3f4f6',
                      }
                }
              >
                {item.ground.name.replace(' Cricket Oval', '').replace(' Practice Ground', '')}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={heatmapEnabled}
          onClick={() => setHeatmapEnabled((prev) => !prev)}
          className={`pointer-events-auto min-h-[36px] rounded-lg border px-3 text-xs font-semibold backdrop-blur-sm ${
            heatmapEnabled ? 'btn-primary border-transparent' : ''
          }`}
          style={
            heatmapEnabled
              ? undefined
              : {
                  backgroundColor: 'rgba(22, 24, 29, 0.88)',
                  borderColor: 'var(--border-strong)',
                  color: '#f3f4f6',
                }
          }
        >
          {heatmapEnabled ? 'AQI Heatmap: ON' : 'AQI Heatmap: OFF'}
        </button>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive map plotting Delhi NCR cricket grounds, AQI heatmap halos, and linked reference points"
        className="h-[310px] w-full sm:h-[340px]"
      />

      <div
        className="space-y-1.5 border-t px-4 py-2.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          color: 'var(--ink-secondary)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#15803d' }} />
              0-50
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#4d7c0f' }} />
              51-100
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#a16207' }} />
              101-200
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#c2410c' }} />
              201-300
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#b91c1c' }} />
              301-400
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#86198f' }} />
              401+
            </span>
          </div>
          <span className="font-mono-tabular text-[11px]">
            {heatmapData
              ? formatSpatialPointsSummary(heatmapData.points, heatmapData.isDemo)
              : 'Click pins for details'}
          </span>
        </div>
        {heatmapData && (
          <p className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
            {heatmapData.spatialCoverageNote}
          </p>
        )}
      </div>
    </section>
  );
}
