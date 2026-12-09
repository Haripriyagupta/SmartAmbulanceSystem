import { env } from '../config/env.js';
import { estimateUrbanEtaSeconds, haversineKm } from '../utils/geo.js';

/**
 * Calculate road distance, ETA, and GeoJSON polyline via OSRM,
 * falling back cleanly to Haversine road-factor estimate if OSRM fails or times out.
 */
export async function getRouteEstimate(origin, destination, { timeoutMs = 3500 } = {}) {
  const straightKm = haversineKm(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude
  );

  // Guard against identical coordinates
  if (straightKm < 0.05) {
    return {
      distanceKm: 0.1,
      etaSeconds: 30,
      geometry: [
        [origin.latitude, origin.longitude],
        [destination.latitude, destination.longitude],
      ],
      provider: 'DIRECT_PROXIMITY',
      etaAvailable: true,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${env.osrmBaseUrl}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);

    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route) throw new Error('OSRM returned no route');

    const coords = Array.isArray(route.geometry?.coordinates)
      ? route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
      : [
          [origin.latitude, origin.longitude],
          [destination.latitude, destination.longitude],
        ];

    return {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      etaSeconds: Math.max(Math.round(route.duration), 60),
      geometry: coords,
      provider: 'OSRM',
      etaAvailable: true,
    };
  } catch {
    // Graceful fallback: 1.25x urban road winding factor over Haversine
    const estimatedRoadKm = Number((straightKm * 1.25).toFixed(2));
    return {
      distanceKm: estimatedRoadKm,
      etaSeconds: estimateUrbanEtaSeconds(estimatedRoadKm),
      geometry: [
        [origin.latitude, origin.longitude],
        [destination.latitude, destination.longitude],
      ],
      provider: 'HAVERSINE_FALLBACK',
      etaAvailable: true,
    };
  } finally {
    clearTimeout(timer);
  }
}
