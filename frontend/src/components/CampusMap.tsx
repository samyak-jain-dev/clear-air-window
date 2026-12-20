import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { ThemeMode } from '../hooks/useTheme';
import type { AqiCategory, GroundEvaluation } from '../types/dashboard';

interface CampusMapProps {
  grounds: GroundEvaluation[];
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
  theme: ThemeMode;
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
      return '#c2410c';
    case 'Very Poor':
      return '#b91c1c';
    case 'Severe':
      return '#86198f';
    default:
      return '#3f3f46';
  }
}

export function CampusMap({ grounds, selectedGroundId, onSelectGround, theme }: CampusMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.625, 77.24],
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
        `<strong>${item.ground.name}</strong><br/>${item.ground.campusZone}<br/>AQI: <strong>${aqiDisplay}</strong> (${item.current.category})<br/>Distance: ${item.distanceKm.toFixed(1)} km (${item.proximity})<br/>Freshness: ${item.freshness.label}`,
      );

      const stationIcon = L.divIcon({
        className: 'custom-station-marker',
        html: `<div class="station-map-dot" style="background:${isOutdated ? '#b91c1c' : '#2563eb'}">${isOutdated ? '!' : 'S'}</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const stationMarker = L.marker(stationLatLng, { icon: stationIcon }).addTo(layerGroup);
      stationMarker.bindPopup(
        `<strong>${item.station.name}</strong><br/>Air-Quality Station<br/>${item.distanceKm.toFixed(1)} km from ${item.ground.name}<br/>Freshness: ${item.freshness.label}`,
      );
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 12 });
    }
  }, [grounds, selectedGroundId, onSelectGround]);

  return (
    <section
      id="campus-map-section"
      aria-label="Delhi NCR cricket ground and monitoring station map"
      className="dash-card relative overflow-hidden"
    >
      <div className="pointer-events-none absolute left-3 top-3 z-[400] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1.5">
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

      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive map plotting Delhi NCR cricket grounds with AQI pins and linked air-quality stations"
        className="h-[310px] w-full sm:h-[340px]"
      />

      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          color: 'var(--ink-secondary)',
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono-tabular rounded px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: '#c2410c' }}>
              AQI
            </span>
            Ground pin
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono-tabular inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold text-white" style={{ backgroundColor: '#2563eb' }}>
              S
            </span>
            Fresh station
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono-tabular inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold text-white" style={{ backgroundColor: '#b91c1c' }}>
              !
            </span>
            Outdated station
          </span>
        </div>
        <span className="font-mono-tabular text-[11px]">Click any pin to focus ground</span>
      </div>
    </section>
  );
}
