import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { GroundEvaluation } from '../types/dashboard';

interface CampusMapProps {
  grounds: GroundEvaluation[];
  selectedGroundId: string;
  onSelectGround: (groundId: string) => void;
}

export function CampusMap({ grounds, selectedGroundId, onSelectGround }: CampusMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.625, 77.24],
      zoom: 11,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    for (const item of grounds) {
      const isSelected = item.ground.groundId === selectedGroundId;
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
          ? '#165b43'
          : item.proximity === 'moderate'
            ? '#8c3d00'
            : '#8f1d24';

      L.polyline([groundLatLng, stationLatLng], {
        color: lineColor,
        weight: isSelected ? 3.5 : 2,
        dashArray: item.proximity === 'distant' ? '6 6' : undefined,
        opacity: isSelected ? 0.95 : 0.65,
      })
        .bindTooltip(`${item.distanceKm.toFixed(1)} km (${item.proximity})`)
        .addTo(layerGroup);

      const groundMarker = L.circleMarker(groundLatLng, {
        radius: isSelected ? 10 : 8,
        fillColor: '#165b43',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 0.95,
      }).addTo(layerGroup);

      groundMarker.on('click', () => onSelectGround(item.ground.groundId));
      groundMarker.bindPopup(
        `<strong>${item.ground.name}</strong><br/>Cricket Ground (${item.ground.campusZone})<br/>Current AQI: <strong>${item.current.aqi ?? 'N/A'}</strong> (${item.current.category})<br/>Confidence: ${item.confidence}`,
      );

      const stationColor =
        item.freshness.status === 'outdated' || item.freshness.status === 'missing'
          ? '#8f1d24'
          : '#0f4c81';

      const stationMarker = L.circleMarker(stationLatLng, {
        radius: isSelected ? 8 : 6,
        fillColor: stationColor,
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.9,
      }).addTo(layerGroup);

      stationMarker.bindPopup(
        `<strong>${item.station.name}</strong><br/>Air-Quality Monitoring Station<br/>Distance to ground: <strong>${item.distanceKm.toFixed(1)} km</strong><br/>Freshness: ${item.freshness.label}`,
      );

      if (isSelected) {
        groundMarker.openPopup();
      }
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [28, 28], maxZoom: 12 });
    }
  }, [grounds, selectedGroundId, onSelectGround]);

  return (
    <section
      id="campus-map-section"
      aria-labelledby="map-heading"
      className="rounded-xl border p-5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div>
        <h2 id="map-heading" className="text-lg font-bold" style={{ color: 'var(--ink-primary)' }}>
          Ground & Monitoring Station Map
        </h2>
        <p className="mt-0.5 text-sm" style={{ color: 'var(--ink-secondary)' }}>
          Green circles mark cricket grounds; blue circles mark fresh stations; red marks outdated sensors.
        </p>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive map of Delhi NCR cricket grounds and air-quality monitoring stations"
        className="mt-4 h-[340px] w-full overflow-hidden rounded-lg border"
        style={{ borderColor: 'var(--border-default)' }}
      />

      <div className="mt-3 flex flex-wrap gap-4 text-xs" style={{ color: 'var(--ink-secondary)' }}>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: '#165b43' }}
          />
          Cricket Ground
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: '#0f4c81' }}
          />
          Fresh Station
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: '#8f1d24' }}
          />
          Outdated / Missing Station
        </span>
      </div>
    </section>
  );
}
