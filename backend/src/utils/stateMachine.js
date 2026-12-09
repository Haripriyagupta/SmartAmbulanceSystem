/**
 * Server-side validated state machine for emergency requests and trips.
 */

export const REQUEST_STATES = [
  'REQUESTED',
  'MATCHING',
  'OFFERED',
  'ACCEPTED',
  'DRIVER_EN_ROUTE',
  'DRIVER_ARRIVED',
  'PATIENT_ONBOARD',
  'HOSPITAL_NOTIFIED',
  'HOSPITAL_ACCEPTED',
  'HOSPITAL_DECLINED',
  'ARRIVED_AT_HOSPITAL',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
];

export const TRIP_STATES = [
  'ACCEPTED',
  'DRIVER_EN_ROUTE',
  'DRIVER_ARRIVED',
  'PATIENT_ONBOARD',
  'ARRIVED_AT_HOSPITAL',
  'COMPLETED',
  'CANCELLED',
];

const TRIP_TRANSITIONS = {
  ACCEPTED: ['DRIVER_EN_ROUTE', 'CANCELLED'],
  DRIVER_EN_ROUTE: ['DRIVER_ARRIVED', 'CANCELLED'],
  DRIVER_ARRIVED: ['PATIENT_ONBOARD', 'CANCELLED'],
  PATIENT_ONBOARD: ['ARRIVED_AT_HOSPITAL'], // Cannot cancel after patient onboard
  ARRIVED_AT_HOSPITAL: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionTrip(currentStatus, nextStatus) {
  const allowed = TRIP_TRANSITIONS[currentStatus] || [];
  return allowed.includes(nextStatus);
}

/**
 * User cancellation rule:
 * - Allowed before PATIENT_ONBOARD
 * - Blocked once PATIENT_ONBOARD, ARRIVED_AT_HOSPITAL, or COMPLETED
 * - Late cancellation fee applies if driver is already DRIVER_EN_ROUTE or DRIVER_ARRIVED
 */
export function evaluateUserCancellation(currentStatus) {
  const blockedStates = ['PATIENT_ONBOARD', 'ARRIVED_AT_HOSPITAL', 'COMPLETED', 'CANCELLED', 'EXPIRED'];
  if (blockedStates.includes(currentStatus)) {
    return {
      allowed: false,
      lateFee: 0,
      reason:
        currentStatus === 'PATIENT_ONBOARD' || currentStatus === 'ARRIVED_AT_HOSPITAL'
          ? 'Cancellation is not permitted after the patient is onboard the ambulance.'
          : `Request cannot be cancelled in status ${currentStatus}.`,
    };
  }

  const lateStates = ['ACCEPTED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED'];
  const lateFee = lateStates.includes(currentStatus) ? 150 : 0;

  return {
    allowed: true,
    lateFee,
    reason:
      lateFee > 0
        ? 'Driver already assigned/dispatched; standard late cancellation fee (INR 150) applies.'
        : 'Free cancellation prior to driver acceptance.',
  };
}
