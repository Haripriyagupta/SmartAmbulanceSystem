import { estimateUrbanEtaSeconds, haversineKm } from '../utils/geo.js';

/**
 * Determine recommended ambulance class (BLS vs ALS) from emergency category & booking flags.
 */
export function determineRecommendedAmbulanceType({
  emergencyType = 'GENERAL',
  priority = 'NORMAL',
  requestedType = null,
}) {
  if (requestedType === 'ALS' || requestedType === 'BLS') return requestedType;
  if (emergencyType === 'CARDIAC') return 'ALS';
  if (emergencyType === 'ACCIDENT' && priority === 'CRITICAL') return 'ALS';
  if (priority === 'CRITICAL') return 'ALS';
  return 'BLS';
}

/**
 * Determine required equipment list based on emergency type.
 */
export function getRequiredEquipment(emergencyType = 'GENERAL', customEquipment = []) {
  const baseMap = {
    CARDIAC: ['defibrillator', 'oxygen'],
    ACCIDENT: ['stretcher', 'first_aid', 'oxygen'],
    PREGNANCY: ['stretcher', 'oxygen'],
    GENERAL: ['stretcher'],
    OTHER: ['stretcher'],
  };
  const base = baseMap[emergencyType] || ['stretcher'];
  return Array.from(new Set([...base, ...(Array.isArray(customEquipment) ? customEquipment : [])]));
}

/**
 * Smart Ambulance Allocation — transparent rule-based v1
 *
 * 1) Filter out unverified, offline, busy, suspended, rejected, or stale-location vehicles.
 * 2) Exclude vehicles missing explicitly required equipment.
 * 3) Rank candidates by estimated ETA/distance, ALS/BLS suitability, and GPS freshness.
 * 4) Return ranked shortlist with human-readable scoring reasons.
 */
export function rankAmbulanceCandidates(
  ambulances,
  {
    pickupLatitude,
    pickupLongitude,
    emergencyType = 'GENERAL',
    priority = 'NORMAL',
    requestedType = null,
    requiredEquipment = [],
    excludedDriverIds = [],
    maxLocationAgeMinutes = 180,
    now = new Date(),
  }
) {
  const targetType = determineRecommendedAmbulanceType({
    emergencyType,
    priority,
    requestedType,
  });
  const neededEquipment = getRequiredEquipment(emergencyType, requiredEquipment);
  const excludedSet = new Set((excludedDriverIds || []).map(Number));
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();

  const eligible = [];

  for (const amb of ambulances) {
    if (!amb) continue;
    if (excludedSet.has(Number(amb.driverId))) continue;
    if (amb.driverVerificationStatus !== 'VERIFIED') continue;
    if (amb.userStatus !== 'ACTIVE') continue;
    if (!amb.driverIsOnline) continue;
    if (amb.availability !== 'AVAILABLE' || amb.activeTripId) continue;
    if (!amb.verifiedAt) continue;
    if (typeof amb.latitude !== 'number' || typeof amb.longitude !== 'number') continue;

    // Check GPS freshness
    const locUpdatedMs = amb.locationUpdatedAt ? new Date(amb.locationUpdatedAt).getTime() : 0;
    const ageMinutes = locUpdatedMs ? (nowMs - locUpdatedMs) / 60000 : Infinity;
    if (ageMinutes > maxLocationAgeMinutes) continue;

    // Check required equipment
    const equipment = Array.isArray(amb.equipment) ? amb.equipment : [];
    const hasAllEquipment = neededEquipment.every((req) => equipment.includes(req));
    if (!hasAllEquipment) continue;

    const distanceKm = haversineKm(pickupLatitude, pickupLongitude, amb.latitude, amb.longitude);
    const etaSeconds = estimateUrbanEtaSeconds(distanceKm);

    // Scoring (higher is better)
    const distanceScore = Math.max(0, 60 - distanceKm * 4); // Closer ambulances score up to 60 pts
    let suitabilityScore = 0;
    if (amb.ambulanceType === targetType) {
      suitabilityScore = 30;
    } else if (amb.ambulanceType === 'ALS' && targetType === 'BLS') {
      // ALS can serve BLS safely, minor penalty to preserve ALS if a close BLS exists
      suitabilityScore = 20;
    } else {
      // BLS when ALS is recommended — strong penalty
      suitabilityScore = 5;
    }

    const freshnessScore = ageMinutes <= 5 ? 10 : ageMinutes <= 30 ? 7 : 3;
    const ratingScore = Math.min(5, Number(amb.driverRatingAvg || 4.5));
    const totalScore = Number((distanceScore + suitabilityScore + freshnessScore + ratingScore).toFixed(2));

    const reasons = [
      `${amb.ambulanceType} unit (${amb.ambulanceType === targetType ? 'exact class match' : 'compatible fallback'})`,
      `${distanceKm} km away (~${Math.ceil(etaSeconds / 60)} min ETA)`,
      ageMinutes <= 5 ? 'Live GPS fresh (<5m)' : `GPS updated ${Math.round(ageMinutes)}m ago`,
    ];

    eligible.push({
      ambulanceId: amb.id,
      driverId: amb.driverId,
      driverUserId: amb.driverUserId,
      driverName: amb.driverName,
      driverPhone: amb.driverPhone,
      registrationNumber: amb.registrationNumber,
      ambulanceType: amb.ambulanceType,
      equipment,
      latitude: amb.latitude,
      longitude: amb.longitude,
      isSimulatedGps: Boolean(amb.isSimulatedGps),
      distanceKm,
      etaSeconds,
      score: totalScore,
      reasons,
    });
  }

  eligible.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
  return {
    recommendedType: targetType,
    requiredEquipment: neededEquipment,
    candidates: eligible,
  };
}
