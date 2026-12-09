import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionTrip, evaluateUserCancellation } from '../src/utils/stateMachine.js';
import { estimateFare, maskLicenseNumber, normalizeLicenseNumber } from '../src/utils/geo.js';

test('Trip state machine enforces forward-only medical progression', () => {
  assert.equal(canTransitionTrip('ACCEPTED', 'DRIVER_EN_ROUTE'), true);
  assert.equal(canTransitionTrip('ACCEPTED', 'COMPLETED'), false);
  assert.equal(canTransitionTrip('PATIENT_ONBOARD', 'ARRIVED_AT_HOSPITAL'), true);
  assert.equal(canTransitionTrip('PATIENT_ONBOARD', 'CANCELLED'), false);
  assert.equal(canTransitionTrip('ARRIVED_AT_HOSPITAL', 'COMPLETED'), true);
});

test('User cancellation is blocked once patient is onboard and charges late fee after dispatch', () => {
  const beforeAccept = evaluateUserCancellation('OFFERED');
  assert.equal(beforeAccept.allowed, true);
  assert.equal(beforeAccept.lateFee, 0);

  const enRoute = evaluateUserCancellation('DRIVER_EN_ROUTE');
  assert.equal(enRoute.allowed, true);
  assert.equal(enRoute.lateFee, 150);

  const onboard = evaluateUserCancellation('PATIENT_ONBOARD');
  assert.equal(onboard.allowed, false);
});

test('License normalization and masking work consistently', () => {
  assert.equal(normalizeLicenseNumber(' mp-09 2020-0011223 '), 'MP0920200011223');
  assert.equal(maskLicenseNumber('MP0920200011223'), 'MP09****1223');
});

test('Fare estimation differentiates BLS vs ALS', () => {
  const bls = estimateFare({ ambulanceType: 'BLS', distanceKm: 5 });
  const als = estimateFare({ ambulanceType: 'ALS', distanceKm: 5 });
  assert.ok(als.totalEstimate > bls.totalEstimate);
});
