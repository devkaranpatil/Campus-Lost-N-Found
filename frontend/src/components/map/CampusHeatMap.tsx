import L from '../../map/leafletSetup';
import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { CAMPUS_CENTER, CAMPUS_ZOOM, LOCATION_COORDS, POSITIONS_ARE_ESTIMATES } from '../../map/campusMap';
import type { LocationCount } from '../../types/map';
import type { CampusLocation } from '../../types/item';

export type HeatMetric = 'total' | 'lost' | 'found';

interface CampusHeatMapProps {
  rows: LocationCount[];
  metric?: HeatMetric;
  selected?: string;
  onSelect?: (location: CampusLocation) => void;
  height?: number;
  /** Shown under the map, e.g. "Open reports". */
  caption?: string;
}

/**
 * leaflet.heat attaches itself to the global `L`, so it is loaded on demand
 * after that global exists and read back from there. If it can't load, the
 * heat glow is skipped and the circles still show.
 */
const loadHeatLayer = async () => {
  await import('leaflet.heat');
  const globalL = (window as unknown as { L?: typeof L }).L;
  return globalL?.heatLayer ?? L.heatLayer;
};

const HeatLayer = ({ points }: { points: L.HeatLatLngTuple[] }) => {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return undefined;
    let layer: L.HeatLayer | undefined;
    let cancelled = false;
    loadHeatLayer()
      .then((heatLayer) => {
        if (cancelled || typeof heatLayer !== 'function') return;
        layer = heatLayer(points, { radius: 38, blur: 28, maxZoom: 19, minOpacity: 0.35 });
        layer.addTo(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      layer?.remove();
    };
  }, [map, points]);
  return null;
};

/**
 * OpenStreetMap of the campus with a heat layer and one clickable circle per
 * location, sized and coloured by how many reports it has.
 */
const CampusHeatMap = ({ rows, metric = 'total', selected, onSelect, height = 420, caption }: CampusHeatMapProps) => {
  const placed = useMemo(
    () =>
      rows
        .map((row) => ({ ...row, coords: LOCATION_COORDS[row.location as CampusLocation], value: row[metric] }))
        .filter((row): row is typeof row & { coords: [number, number] } => Boolean(row.coords) && row.value > 0),
    [rows, metric]
  );
  const max = Math.max(1, ...placed.map((row) => row.value));
  const heatPoints = useMemo<L.HeatLatLngTuple[]>(
    () => placed.map((row) => [row.coords[0], row.coords[1], row.value / max]),
    [placed, max]
  );
  const unplaced = rows.filter((row) => !LOCATION_COORDS[row.location as CampusLocation] && row[metric] > 0);

  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-lg border border-slate-200" style={{ height }}>
        <MapContainer center={CAMPUS_CENTER} zoom={CAMPUS_ZOOM} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
          <HeatLayer points={heatPoints} />
          {placed.map((row) => {
            const share = row.value / max;
            const isSelected = selected === row.location;
            return (
              <CircleMarker
                key={row.location}
                center={row.coords}
                radius={9 + share * 14}
                pathOptions={{
                  color: isSelected ? '#0f172a' : '#ffffff',
                  weight: isSelected ? 3 : 2,
                  fillColor: share > 0.66 ? '#dc2626' : share > 0.33 ? '#f59e0b' : '#2563eb',
                  fillOpacity: 0.85,
                }}
                eventHandlers={onSelect ? { click: () => onSelect(row.location as CampusLocation) } : undefined}
              >
                <Tooltip direction="top" offset={[0, -6]}>
                  <strong>{row.location}</strong>: {row.value} report{row.value === 1 ? '' : 's'}
                  {metric === 'total' && ` (${row.lost} lost, ${row.found} found)`}
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {caption && <span>{caption}</span>}
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-600" /> fewer</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" /> more</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" /> most</span>
        {onSelect && <span>Click a circle to see its reports.</span>}
        {unplaced.length > 0 && <span>Not on the map: {unplaced.map((row) => `${row.location} (${row[metric]})`).join(', ')}.</span>}
        {POSITIONS_ARE_ESTIMATES && <span>Spots are approximate.</span>}
      </figcaption>
    </figure>
  );
};

export default CampusHeatMap;
