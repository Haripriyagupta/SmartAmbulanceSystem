import { rankAmbulanceCandidates } from './allocationService.js';
import { rankHospitals } from './hospitalScoringService.js';
import { getRouteEstimate } from './routingService.js';
import { estimateFare } from '../utils/geo.js';

export function createDispatchService(store, ioRef = null) {
  function emitToRoom(room, event, payload) {
    const io = ioRef?.current;
    if (io) {
      io.to(room).emit(event, payload);
    }
  }

  async function offerNextAmbulance(request) {
    const allAmbulances = await store.listCandidateAmbulances();
    const ranking = rankAmbulanceCandidates(allAmbulances, {
      pickupLatitude: request.pickupLatitude,
      pickupLongitude: request.pickupLongitude,
      emergencyType: request.emergencyType,
      priority: request.priority,
      requestedType: request.recommendedAmbulanceType,
      requiredEquipment: request.requiredEquipment,
      excludedDriverIds: request.rejectedDriverIds || [],
    });

    if (!ranking.candidates.length) {
      const updated = await store.updateEmergencyRequest(request.id, {
        status: 'EXPIRED',
        assignedAmbulanceId: null,
        assignedDriverId: null,
      });
      await store.createNotification({
        recipientUserId: request.requesterId,
        type: 'NO_AMBULANCE_AVAILABLE',
        title: 'No Verified Ambulance Available',
        body: 'No eligible ambulance could accept right now. Please call 108 / 112 immediately for urgent assistance.',
        payload: { requestId: request.id },
      });
      emitToRoom(`user:${request.requesterId}`, 'request:updated', updated);
      emitToRoom('admins', 'admin:alert', { type: 'NO_AMBULANCE', requestId: request.id });
      return { offered: false, candidate: null, request: updated, ranking };
    }

    const best = ranking.candidates[0];
    const fare = estimateFare({
      ambulanceType: best.ambulanceType,
      distanceKm: best.distanceKm + 4,
      priority: request.priority,
    });

    const updated = await store.updateEmergencyRequest(request.id, {
      status: 'OFFERED',
      assignedAmbulanceId: best.ambulanceId,
      assignedDriverId: best.driverId,
      fareEstimate: fare.totalEstimate,
    });

    await store.createNotification({
      recipientUserId: best.driverUserId,
      type: 'NEW_EMERGENCY_OFFER',
      title: request.bookingMode === 'SOS' ? 'URGENT SOS Emergency Offer' : 'New Ambulance Request',
      body: `${request.emergencyType} emergency near ${request.pickupAddress} (${best.distanceKm} km away).`,
      payload: { requestId: request.id, emergencyType: request.emergencyType, priority: request.priority },
    });

    emitToRoom(`driver:${best.driverId}`, 'driver:offer', {
      request: updated,
      candidate: best,
    });
    emitToRoom(`user:${request.requesterId}`, 'request:updated', updated);
    emitToRoom('admins', 'admin:request_updated', updated);

    return { offered: true, candidate: best, request: updated, ranking };
  }

  async function recommendAndNotifyHospitals(request, { notifyTop = false, tripId = null } = {}) {
    const hospitals = await store.listHospitals({ verificationStatus: 'VERIFIED' });
    const ranked = rankHospitals(hospitals, {
      pickupLatitude: request.pickupLatitude,
      pickupLongitude: request.pickupLongitude,
      emergencyType: request.emergencyType,
      preferredHospitalType: request.preferredHospitalType,
    });

    const topIds = ranked.slice(0, 5).map((h) => h.hospitalId);
    await store.updateEmergencyRequest(request.id, { recommendedHospitalIds: topIds });

    if (notifyTop && ranked.length > 0 && tripId) {
      const primary = ranked[0];
      const route = await getRouteEstimate(
        { latitude: request.pickupLatitude, longitude: request.pickupLongitude },
        { latitude: primary.latitude, longitude: primary.longitude }
      );
      await store.updateTrip(tripId, {
        hospitalId: primary.hospitalId,
        hospitalAckStatus: 'NOTIFIED',
        distanceKm: route.distanceKm,
        etaSeconds: route.etaSeconds,
      });
      await store.createNotification({
        recipientUserId: primary.representativeUserId,
        type: 'INCOMING_AMBULANCE',
        title: `Incoming ${request.emergencyType} Ambulance`,
        body: `ETA ~${Math.ceil(route.etaSeconds / 60)} min (${route.distanceKm} km). Please confirm readiness.`,
        payload: { tripId, requestId: request.id, emergencyType: request.emergencyType },
      });
      emitToRoom(`hospital:${primary.hospitalId}`, 'hospital:incoming', {
        tripId,
        requestId: request.id,
        emergencyType: request.emergencyType,
        etaSeconds: route.etaSeconds,
        distanceKm: route.distanceKm,
      });
    }

    return ranked;
  }

  return {
    offerNextAmbulance,
    recommendAndNotifyHospitals,
    emitToRoom,
  };
}
