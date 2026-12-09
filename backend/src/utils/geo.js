/**
 * Geographic, masking, and fare estimation utilities.
 */

export const INDORE_CENTER = { latitude: 22.7196, longitude: 75.8577 };

export function isValidCoordinate(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Haversine great-circle distance in kilometers.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Estimate urban road travel time (seconds) from distance when OSRM is unavailable.
 * Uses 28 km/h average emergency urban speed in Indore.
 */
export function estimateUrbanEtaSeconds(distanceKm) {
  const avgSpeedKmh = 28;
  const seconds = Math.round((Math.max(distanceKm, 0.2) / avgSpeedKmh) * 3600);
  return Math.max(seconds, 60);
}

/**
 * Normalize Driving License number for login uniqueness (uppercase, strip spaces/hyphens).
 */
export function normalizeLicenseNumber(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');
}

/**
 * Mask Driving License for public/summary display, keeping prefix and last 4 chars.
 */
export function maskLicenseNumber(raw) {
  const clean = normalizeLicenseNumber(raw);
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

/**
 * Transparent rule-based fare estimator (INR).
 */
export function estimateFare({ ambulanceType = 'BLS', distanceKm = 4, priority = 'NORMAL' }) {
  const baseFare = ambulanceType === 'ALS' ? 850 : 450;
  const perKmRate = ambulanceType === 'ALS' ? 35 : 22;
  const billableKm = Math.max(Number(distanceKm) || 0, 1);
  const total = Math.round(baseFare + billableKm * perKmRate);
  return {
    currency: 'INR',
    ambulanceType,
    baseFare,
    perKmRate,
    estimatedKm: Number(billableKm.toFixed(2)),
    priorityNote: priority === 'CRITICAL' ? 'SOS priority dispatch — no surge applied' : 'Standard tariff',
    totalEstimate: total,
  };
}
