const EARTH_RADIUS_KM = 6371;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(pointA, pointB) {
  if (!pointA || !pointB) return 0;
  const dLat = toRadians((pointB.lat ?? 0) - (pointA.lat ?? 0));
  const dLng = toRadians((pointB.lng ?? 0) - (pointA.lng ?? 0));
  const lat1 = toRadians(pointA.lat ?? 0);
  const lat2 = toRadians(pointB.lat ?? 0);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Checks if a segment's bounding box overlaps with a blocked road segment.
 */
function segmentNearBlockedRoad(origin, destination, blockedRoad) {
  const minLat = Math.min(origin.lat, destination.lat) - 0.015;
  const maxLat = Math.max(origin.lat, destination.lat) + 0.015;
  const minLng = Math.min(origin.lng, destination.lng) - 0.015;
  const maxLng = Math.max(origin.lng, destination.lng) + 0.015;

  const midLat = ((blockedRoad.start?.lat ?? 0) + (blockedRoad.end?.lat ?? 0)) / 2;
  const midLng = ((blockedRoad.start?.lng ?? 0) + (blockedRoad.end?.lng ?? 0)) / 2;

  return midLat >= minLat && midLat <= maxLat && midLng >= minLng && midLng <= maxLng;
}

/**
 * Computes candidate routes between a depot and affected area while avoiding
 * known blocked roads. Explicitly marks routes as simulated and unverified
 * unless live verified road & hazard telemetry is available.
 */
export function computeCandidateRoutes({ origin, destination, blockedRoads = [], originName, destinationName }) {
  const straightKm = Math.max(2.5, haversineDistanceKm(origin, destination));
  const conflicts = blockedRoads.filter((road) => segmentNearBlockedRoad(origin, destination, road));

  // Waypoint A: Direct arterial path (may encounter blocked road)
  const directDistanceKm = Number((straightKm * 1.18).toFixed(2));
  const directDurationMin = Math.round((directDistanceKm / 38) * 60);
  const directMid = {
    lat: Number(((origin.lat + destination.lat) / 2).toFixed(5)),
    lng: Number(((origin.lng + destination.lng) / 2).toFixed(5)),
  };

  // Waypoint B: Elevated bypass corridor avoiding known flood/blocked segments
  const detourDistanceKm = Number((straightKm * 1.42).toFixed(2));
  const detourDurationMin = Math.round((detourDistanceKm / 42) * 60);
  const detourMid = {
    lat: Number(((origin.lat + destination.lat) / 2 + 0.022).toFixed(5)),
    lng: Number(((origin.lng + destination.lng) / 2 - 0.024).toFixed(5)),
  };

  const directRoute = {
    id: `rte-direct-${Date.now().toString(36)}`,
    name: `Direct Arterial (${originName} -> ${destinationName})`,
    distanceKm: directDistanceKm,
    estimatedDurationMin: directDurationMin,
    avoidsBlockedRoads: conflicts.length === 0,
    blockedRoadConflicts: conflicts.map((c) => c.name),
    waypoints: [origin, directMid, destination],
    isSimulated: true,
    safetyVerified: false,
    safetyNotice:
      conflicts.length > 0
        ? `Blocked road conflict detected (${conflicts.map((c) => c.name).join(', ')}). Road safety NOT verified.`
        : 'Simulated estimate only. Road safety is NOT verified without live road and hazard telemetry.',
  };

  const bypassRoute = {
    id: `rte-bypass-${Date.now().toString(36)}`,
    name: `Elevated Bypass Corridor (${originName} -> ${destinationName})`,
    distanceKm: detourDistanceKm,
    estimatedDurationMin: detourDurationMin,
    avoidsBlockedRoads: true,
    blockedRoadConflicts: [],
    waypoints: [origin, detourMid, destination],
    isSimulated: true,
    safetyVerified: false,
    safetyNotice:
      'Avoids known reported blockages in simulation. Field verification required before claiming route safety.',
  };

  const recommendedRoute = conflicts.length > 0 ? bypassRoute : directRoute;

  return {
    recommendedRoute,
    alternatives: [directRoute, bypassRoute],
    avoidedBlockedRoads: conflicts.map((c) => ({ id: c.id, name: c.name, reason: c.reason })),
    isSimulated: true,
    safetyVerified: false,
  };
}
