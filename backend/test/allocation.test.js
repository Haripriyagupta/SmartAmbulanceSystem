import test from 'node:test';
import assert from 'node:assert/strict';
import {
  determineRecommendedAmbulanceType,
  getRequiredEquipment,
  rankAmbulanceCandidates,
} from '../src/services/allocationService.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const FRESH_TS = '2026-12-09T09:58:00Z';
const STALE_TS = '2026-12-09T02:00:00Z'; // 8 hours old

test('determineRecommendedAmbulanceType selects ALS for cardiac or critical SOS', () => {
  assert.equal(determineRecommendedAmbulanceType({ emergencyType: 'CARDIAC', priority: 'NORMAL' }), 'ALS');
  assert.equal(determineRecommendedAmbulanceType({ emergencyType: 'GENERAL', priority: 'CRITICAL' }), 'ALS');
  assert.equal(determineRecommendedAmbulanceType({ emergencyType: 'GENERAL', priority: 'NORMAL' }), 'BLS');
  assert.equal(
    determineRecommendedAmbulanceType({ emergencyType: 'GENERAL', priority: 'NORMAL', requestedType: 'ALS' }),
    'ALS'
  );
});

test('getRequiredEquipment maps cardiac and accident essentials', () => {
  const cardiacEq = getRequiredEquipment('CARDIAC');
  assert.ok(cardiacEq.includes('defibrillator'));
  assert.ok(cardiacEq.includes('oxygen'));
});

test('rankAmbulanceCandidates filters unverified, offline, busy, stale, and missing equipment', () => {
  const fleet = [
    {
      id: 1,
      driverId: 11,
      driverUserId: 101,
      driverName: 'Verified ALS',
      driverVerificationStatus: 'VERIFIED',
      userStatus: 'ACTIVE',
      driverIsOnline: true,
      availability: 'AVAILABLE',
      activeTripId: null,
      verifiedAt: FRESH_TS,
      ambulanceType: 'ALS',
      equipment: ['defibrillator', 'oxygen', 'stretcher'],
      latitude: 22.7244,
      longitude: 75.8839,
      locationUpdatedAt: FRESH_TS,
      driverRatingAvg: 4.8,
    },
    {
      id: 2,
      driverId: 12,
      driverUserId: 102,
      driverName: 'Unverified Closer',
      driverVerificationStatus: 'PENDING',
      userStatus: 'PENDING_VERIFICATION',
      driverIsOnline: true,
      availability: 'AVAILABLE',
      activeTripId: null,
      verifiedAt: null,
      ambulanceType: 'ALS',
      equipment: ['defibrillator', 'oxygen', 'stretcher'],
      latitude: 22.725,
      longitude: 75.884,
      locationUpdatedAt: FRESH_TS,
    },
    {
      id: 3,
      driverId: 13,
      driverUserId: 103,
      driverName: 'Busy ALS',
      driverVerificationStatus: 'VERIFIED',
      userStatus: 'ACTIVE',
      driverIsOnline: true,
      availability: 'BUSY',
      activeTripId: 99,
      verifiedAt: FRESH_TS,
      ambulanceType: 'ALS',
      equipment: ['defibrillator', 'oxygen', 'stretcher'],
      latitude: 22.725,
      longitude: 75.884,
      locationUpdatedAt: FRESH_TS,
    },
    {
      id: 4,
      driverId: 14,
      driverUserId: 104,
      driverName: 'Stale GPS ALS',
      driverVerificationStatus: 'VERIFIED',
      userStatus: 'ACTIVE',
      driverIsOnline: true,
      availability: 'AVAILABLE',
      activeTripId: null,
      verifiedAt: FRESH_TS,
      ambulanceType: 'ALS',
      equipment: ['defibrillator', 'oxygen', 'stretcher'],
      latitude: 22.725,
      longitude: 75.884,
      locationUpdatedAt: STALE_TS,
    },
    {
      id: 5,
      driverId: 15,
      driverUserId: 105,
      driverName: 'BLS Missing Defib',
      driverVerificationStatus: 'VERIFIED',
      userStatus: 'ACTIVE',
      driverIsOnline: true,
      availability: 'AVAILABLE',
      activeTripId: null,
      verifiedAt: FRESH_TS,
      ambulanceType: 'BLS',
      equipment: ['oxygen', 'stretcher'],
      latitude: 22.725,
      longitude: 75.884,
      locationUpdatedAt: FRESH_TS,
    },
  ];

  const result = rankAmbulanceCandidates(fleet, {
    pickupLatitude: 22.725,
    pickupLongitude: 75.884,
    emergencyType: 'CARDIAC',
    priority: 'CRITICAL',
    now: NOW,
  });

  assert.equal(result.recommendedType, 'ALS');
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].ambulanceId, 1);
});

test('rankAmbulanceCandidates excludes previously rejected drivers', () => {
  const fleet = [
    {
      id: 1,
      driverId: 11,
      driverVerificationStatus: 'VERIFIED',
      userStatus: 'ACTIVE',
      driverIsOnline: true,
      availability: 'AVAILABLE',
      activeTripId: null,
      verifiedAt: FRESH_TS,
      ambulanceType: 'BLS',
      equipment: ['stretcher', 'oxygen'],
      latitude: 22.72,
      longitude: 75.88,
      locationUpdatedAt: FRESH_TS,
    },
  ];

  const result = rankAmbulanceCandidates(fleet, {
    pickupLatitude: 22.72,
    pickupLongitude: 75.88,
    emergencyType: 'GENERAL',
    excludedDriverIds: [11],
    now: NOW,
  });
  assert.equal(result.candidates.length, 0);
});
