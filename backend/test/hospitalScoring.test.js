import test from 'node:test';
import assert from 'node:assert/strict';
import { rankHospitals } from '../src/services/hospitalScoringService.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const FRESH = '2026-12-09T09:30:00Z';
const STALE = '2026-12-06T09:30:00Z'; // 3 days old

test('rankHospitals prioritizes critical cardiac care fit over rating and excludes CLOSED/UNVERIFIED', () => {
  const hospitals = [
    {
      id: 1,
      name: 'Verified Cardiac Hospital',
      hospitalType: 'PRIVATE',
      verificationStatus: 'VERIFIED',
      emergencyStatus: 'OPEN',
      latitude: 22.7327,
      longitude: 75.8891,
      ratingAvg: 4.1,
      latestFacility: {
        emergencyBeds: 10,
        icuBeds: 4,
        cardiacCare: true,
        traumaCare: false,
        emergencyStatus: 'OPEN',
        updatedAt: FRESH,
      },
    },
    {
      id: 2,
      name: 'High Rated Non-Cardiac',
      hospitalType: 'PRIVATE',
      verificationStatus: 'VERIFIED',
      emergencyStatus: 'OPEN',
      latitude: 22.7327,
      longitude: 75.8891,
      ratingAvg: 5.0,
      latestFacility: {
        emergencyBeds: 12,
        icuBeds: 5,
        cardiacCare: false,
        traumaCare: true,
        emergencyStatus: 'OPEN',
        updatedAt: FRESH,
      },
    },
    {
      id: 3,
      name: 'Closed Hospital',
      hospitalType: 'GOVT',
      verificationStatus: 'VERIFIED',
      emergencyStatus: 'CLOSED',
      latitude: 22.7327,
      longitude: 75.8891,
      ratingAvg: 4.9,
      latestFacility: { cardiacCare: true, emergencyStatus: 'CLOSED', updatedAt: FRESH },
    },
    {
      id: 4,
      name: 'Pending Verification Hospital',
      hospitalType: 'PRIVATE',
      verificationStatus: 'PENDING',
      emergencyStatus: 'OPEN',
      latitude: 22.7327,
      longitude: 75.8891,
      ratingAvg: 4.9,
      latestFacility: { cardiacCare: true, emergencyStatus: 'OPEN', updatedAt: FRESH },
    },
  ];

  const ranked = rankHospitals(hospitals, {
    pickupLatitude: 22.732,
    pickupLongitude: 75.889,
    emergencyType: 'CARDIAC',
    now: NOW,
  });

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].hospitalId, 1);
  assert.equal(ranked[0].careMatched, true);
  assert.equal(ranked[0].capacityFreshness, 'FRESH');
});

test('rankHospitals flags stale capacity data and ranks fresh updates higher', () => {
  const hospitals = [
    {
      id: 1,
      name: 'Stale Trauma Hospital',
      hospitalType: 'PRIVATE',
      verificationStatus: 'VERIFIED',
      emergencyStatus: 'OPEN',
      latitude: 22.73,
      longitude: 75.88,
      ratingAvg: 4.5,
      latestFacility: {
        emergencyBeds: 20,
        icuBeds: 10,
        traumaCare: true,
        emergencyStatus: 'OPEN',
        updatedAt: STALE,
      },
    },
    {
      id: 2,
      name: 'Fresh Trauma Hospital',
      hospitalType: 'PRIVATE',
      verificationStatus: 'VERIFIED',
      emergencyStatus: 'OPEN',
      latitude: 22.73,
      longitude: 75.88,
      ratingAvg: 4.5,
      latestFacility: {
        emergencyBeds: 8,
        icuBeds: 3,
        traumaCare: true,
        emergencyStatus: 'OPEN',
        updatedAt: FRESH,
      },
    },
  ];

  const ranked = rankHospitals(hospitals, {
    pickupLatitude: 22.73,
    pickupLongitude: 75.88,
    emergencyType: 'ACCIDENT',
    now: NOW,
  });

  assert.equal(ranked[0].hospitalId, 2);
  assert.equal(ranked[0].capacityFreshness, 'FRESH');
  assert.equal(ranked[1].capacityFreshness, 'STALE');
});
