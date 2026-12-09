import { estimateUrbanEtaSeconds, haversineKm } from '../utils/geo.js';

const EMERGENCY_CAPABILITY_MAP = {
  ACCIDENT: { field: 'traumaCare', label: 'Trauma Care' },
  CARDIAC: { field: 'cardiacCare', label: 'Cardiac Care' },
  PREGNANCY: { field: 'maternityCare', label: 'Maternity & NICU Care' },
  GENERAL: { field: null, label: 'General Emergency Department' },
  OTHER: { field: null, label: 'Emergency Care' },
};

/**
 * Smart Hospital Recommendation — transparent rule-based v1
 *
 * Scores verified hospitals using:
 *  - Required department/care match (critical-care fit comes first)
 *  - Emergency intake status (OPEN > LIMITED; CLOSED excluded)
 *  - Facility/bed capacity freshness (stale/missing reduces confidence; never treated as confirmed bed)
 *  - Travel distance/ETA
 *  - Optional Govt/Private preference + modest rating factor
 */
export function rankHospitals(
  hospitals,
  {
    pickupLatitude,
    pickupLongitude,
    emergencyType = 'GENERAL',
    preferredHospitalType = 'ANY',
    now = new Date(),
  }
) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const careReq = EMERGENCY_CAPABILITY_MAP[emergencyType] || EMERGENCY_CAPABILITY_MAP.GENERAL;
  const ranked = [];

  for (const hosp of hospitals) {
    if (!hosp) continue;
    if (hosp.verificationStatus !== 'VERIFIED') continue;
    if (hosp.emergencyStatus === 'CLOSED') continue;

    const facility = hosp.latestFacility || null;
    if (facility && facility.emergencyStatus === 'CLOSED') continue;

    const distanceKm = haversineKm(pickupLatitude, pickupLongitude, hosp.latitude, hosp.longitude);
    const etaSeconds = estimateUrbanEtaSeconds(distanceKm);

    const reasons = [];
    let score = 0;

    // 1. Care match (up to 40 pts; rating can never outweigh critical-care fit)
    let careMatched = true;
    if (careReq.field) {
      careMatched = Boolean(facility?.[careReq.field]);
      if (careMatched) {
        score += 40;
        reasons.push(`Verified ${careReq.label} available`);
      } else {
        score += 5;
        reasons.push(`No verified ${careReq.label} flag (deprioritized)`);
      }
    } else {
      score += 25;
      reasons.push('General emergency intake supported');
    }

    // 2. Emergency intake status (up to 15 pts)
    const intake = facility?.emergencyStatus || hosp.emergencyStatus || 'OPEN';
    if (intake === 'OPEN') {
      score += 15;
      reasons.push('Emergency intake OPEN');
    } else {
      score += 6;
      reasons.push('Emergency intake LIMITED');
    }

    // 3. Capacity freshness & bed transparency (up to 20 pts)
    const updatedMs = facility?.updatedAt ? new Date(facility.updatedAt).getTime() : 0;
    const ageHours = updatedMs ? (nowMs - updatedMs) / 3600000 : Infinity;
    let capacityFreshness = 'MISSING';
    if (ageHours <= 4) {
      capacityFreshness = 'FRESH';
      score += 15;
    } else if (ageHours <= 24) {
      capacityFreshness = 'RECENT';
      score += 9;
    } else {
      capacityFreshness = 'STALE';
      score += 2;
    }

    const emergencyBeds = Number(facility?.emergencyBeds || 0);
    const icuBeds = Number(facility?.icuBeds || 0);
    if (capacityFreshness !== 'STALE' && emergencyBeds > 0) {
      score += 5;
      reasons.push(`Staff-reported beds: ${emergencyBeds} ER / ${icuBeds} ICU`);
    } else {
      reasons.push('Capacity data stale or unconfirmed — verify on arrival');
    }

    // 4. Travel distance / ETA (up to 25 pts)
    const distanceScore = Math.max(0, 25 - distanceKm * 2.2);
    score += distanceScore;
    reasons.push(`${distanceKm} km (~${Math.ceil(etaSeconds / 60)} min estimated travel)`);

    // 5. Govt/Private preference + modest rating (up to 8 pts)
    if (preferredHospitalType && preferredHospitalType !== 'ANY') {
      if (hosp.hospitalType === preferredHospitalType) {
        score += 5;
        reasons.push(`Matches ${preferredHospitalType} preference`);
      }
    }
    const ratingFactor = Math.min(3, (Number(hosp.ratingAvg || 4.0) / 5) * 3);
    score += ratingFactor;

    ranked.push({
      hospitalId: hosp.id,
      representativeUserId: hosp.representativeUserId,
      name: hosp.name,
      hospitalType: hosp.hospitalType,
      address: hosp.address,
      phone: hosp.phone,
      latitude: hosp.latitude,
      longitude: hosp.longitude,
      emergencyStatus: intake,
      ratingAvg: Number(hosp.ratingAvg || 4.0),
      careMatched,
      capacityFreshness,
      isDemoData: Boolean(facility?.isDemoData ?? hosp.dataSource === 'DEMO_SEED'),
      facilitySnapshot: facility
        ? {
            emergencyBeds: facility.emergencyBeds,
            icuBeds: facility.icuBeds,
            ventilators: facility.ventilators,
            traumaCare: Boolean(facility.traumaCare),
            cardiacCare: Boolean(facility.cardiacCare),
            maternityCare: Boolean(facility.maternityCare),
            nicu: Boolean(facility.nicu),
            updatedAt: facility.updatedAt,
            notes: facility.notes || null,
          }
        : null,
      distanceKm,
      etaSeconds,
      score: Number(score.toFixed(2)),
      reasons,
    });
  }

  ranked.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
  return ranked;
}
