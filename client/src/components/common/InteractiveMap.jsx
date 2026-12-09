import { useMemo, useState } from 'react';
import { MapPin, AlertTriangle, Navigation } from 'lucide-react';
import StatusBadge from './StatusBadge.jsx';

const MAP_BOUNDS = {
  minLat: 12.96,
  maxLat: 13.11,
  minLng: 80.15,
  maxLng: 80.30,
};

function projectPoint(point, width = 760, height = 360) {
  const lat = Number(point?.lat ?? 13.04);
  const lng = Number(point?.lng ?? 80.23);
  const xRatio = (lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng);
  const yRatio = 1 - (lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);

  const clampedX = Math.max(0.06, Math.min(0.94, xRatio));
  const clampedY = Math.max(0.08, Math.min(0.92, yRatio));

  return {
    x: Math.round(clampedX * width),
    y: Math.round(clampedY * height),
  };
}

/**
 * Interactive geospatial command map supporting live markers, hazard zones,
 * depots, fleet assets, blocked roads, and candidate routes.
 * Clearly indicates simulated tactical mode when Google Maps browser key is unset.
 */
export default function InteractiveMap({
  disasters = [],
  affectedAreas = [],
  depots = [],
  vehicles = [],
  blockedRoads = [],
  routes = [],
  heightClass = 'h-80',
}) {
  const [selectedItem, setSelectedItem] = useState(null);
  const hasGoogleMapsKey = Boolean(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY &&
      import.meta.env.VITE_GOOGLE_MAPS_API_KEY !== 'your_restricted_browser_maps_key_here'
  );

  const width = 760;
  const height = 360;

  const projectedRoutes = useMemo(() => {
    return routes.flatMap((routeRecord) => {
      const candidates = routeRecord.alternatives || (routeRecord.recommendedRoute ? [routeRecord.recommendedRoute] : []);
      return candidates.map((cand) => ({
        ...cand,
        pointsString: (cand.waypoints || [])
          .map((pt) => {
            const p = projectPoint(pt, width, height);
            return `${p.x},${p.y}`;
          })
          .join(' '),
      }));
    });
  }, [routes]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-emerald-600" />
          <span className="text-xs font-semibold text-slate-800">
            Operational Tactical Map
          </span>
          <StatusBadge
            status="simulated"
            label={hasGoogleMapsKey ? 'Google Maps Key Present (Tactical Overlay)' : 'Simulated Map View'}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Disaster
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Affected Area
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Depot
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Vehicle
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3 bg-rose-600" /> Blocked Road
          </span>
        </div>
      </div>

      <div className={`relative w-full bg-slate-900 ${heightClass}`}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full w-full select-none"
          role="img"
          aria-label="Interactive emergency logistics tactical map"
        >
          {/* Subtle coordinate grid */}
          <defs>
            <pattern id="grid" width="38" height="36" patternUnits="userSpaceOnUse">
              <path
                d="M 38 0 L 0 0 0 36"
                fill="none"
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width={width} height={height} fill="#0f172a" />
          <rect width={width} height={height} fill="url(#grid)" />

          {/* Planned candidate routes */}
          {projectedRoutes.map((route) => (
            <polyline
              key={route.id}
              points={route.pointsString}
              fill="none"
              stroke={route.avoidsBlockedRoads ? '#10b981' : '#f97316'}
              strokeWidth={route.avoidsBlockedRoads ? '3.5' : '2.5'}
              strokeDasharray={route.avoidsBlockedRoads ? undefined : '6 4'}
              opacity="0.85"
              className="cursor-pointer"
              onClick={() =>
                setSelectedItem({
                  kind: 'Route',
                  title: route.name,
                  subtitle: `${route.distanceKm} km · ~${route.estimatedDurationMin} min`,
                  detail: route.safetyNotice,
                })
              }
            />
          ))}

          {/* Blocked roads */}
          {blockedRoads.map((road) => {
            const p1 = projectPoint(road.start, width, height);
            const p2 = projectPoint(road.end, width, height);
            return (
              <g
                key={road.id}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedItem({
                    kind: 'Blocked Road',
                    title: road.name,
                    subtitle: road.severity,
                    detail: road.reason,
                  })
                }
              >
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#e11d48"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <circle cx={(p1.x + p2.x) / 2} cy={(p1.y + p2.y) / 2} r="7" fill="#be123c" />
                <text
                  x={(p1.x + p2.x) / 2}
                  y={(p1.y + p2.y) / 2 + 3}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="9"
                  fontWeight="bold"
                >
                  !
                </text>
              </g>
            );
          })}

          {/* Disaster hazard circles */}
          {disasters.map((dis) => {
            const p = projectPoint(dis.epicenter, width, height);
            const r = Math.min(70, Math.max(24, Number(dis.radiusKm || 8) * 3.2));
            return (
              <g
                key={dis.id}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedItem({
                    kind: 'Disaster',
                    title: dis.title,
                    subtitle: `${dis.type} · ${dis.severity} (${dis.status})`,
                    detail: `Radius ${dis.radiusKm} km`,
                  })
                }
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill="rgba(239, 68, 68, 0.16)"
                  stroke="rgba(239, 68, 68, 0.7)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <circle cx={p.x} cy={p.y} r="7" fill="#ef4444" stroke="#ffffff" strokeWidth="1.5" />
              </g>
            );
          })}

          {/* Affected areas */}
          {affectedAreas.map((area) => {
            const p = projectPoint(area.location, width, height);
            return (
              <g
                key={area.id}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedItem({
                    kind: 'Affected Area',
                    title: area.name,
                    subtitle: `Pop: ${Number(area.estimatedPopulation || 0).toLocaleString()} · ${area.accessibilityStatus}`,
                    detail: `Priority Score: ${area.priorityScore ?? 'N/A'}/100`,
                  })
                }
              >
                <circle cx={p.x} cy={p.y} r="6.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
                <text
                  x={p.x + 10}
                  y={p.y + 4}
                  fill="#fef3c7"
                  fontSize="10"
                  fontWeight="500"
                >
                  {area.name.slice(0, 22)}
                </text>
              </g>
            );
          })}

          {/* Depots */}
          {depots.map((depot) => {
            const p = projectPoint(depot.location, width, height);
            return (
              <g
                key={depot.id}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedItem({
                    kind: 'Supply Depot',
                    title: depot.name,
                    subtitle: depot.address,
                    detail: `Coords: ${depot.location.lat}, ${depot.location.lng}`,
                  })
                }
              >
                <rect
                  x={p.x - 6}
                  y={p.y - 6}
                  width="12"
                  height="12"
                  rx="2"
                  fill="#10b981"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <text x={p.x + 10} y={p.y + 4} fill="#a7f3d0" fontSize="10" fontWeight="600">
                  {depot.name}
                </text>
              </g>
            );
          })}

          {/* Fleet vehicles */}
          {vehicles.map((veh) => {
            const p = projectPoint(veh.currentLocation, width, height);
            return (
              <g
                key={veh.id}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedItem({
                    kind: 'Vehicle',
                    title: veh.callSign,
                    subtitle: `${veh.vehicleType} · ${veh.status}`,
                    detail: `Capacity: ${veh.capacityKg} kg`,
                  })
                }
              >
                <polygon
                  points={`${p.x},${p.y - 7} ${p.x + 6},${p.y + 5} ${p.x - 6},${p.y + 5}`}
                  fill="#0ea5e9"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
        </svg>

        {selectedItem && (
          <div className="absolute bottom-3 left-3 right-3 rounded-lg border border-slate-700 bg-slate-950/90 p-3 text-xs text-slate-100 backdrop-blur-xs sm:left-auto sm:w-80">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <MapPin className="h-3.5 w-3.5" />
                <span>{selectedItem.kind}: {selectedItem.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Close map marker details"
              >
                ×
              </button>
            </div>
            <p className="mt-1 text-slate-300">{selectedItem.subtitle}</p>
            {selectedItem.detail && (
              <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-300">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{selectedItem.detail}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
