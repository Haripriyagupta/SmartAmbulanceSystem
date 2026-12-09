import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { getRouteEstimate } from '../services/routingService.js';
import { isValidCoordinate } from '../utils/geo.js';
import { canTransitionTrip } from '../utils/stateMachine.js';

export function createDriverRoutes(store, dispatchService) {
  const router = express.Router();

  // Driver dashboard state (allows pending drivers to view verification status)
  router.get('/dashboard', authenticate(store, { allowPending: true }), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const driver = await store.findDriverByUserId(req.user.id);
      if (!driver) return res.status(404).json({ error: 'Driver profile not found' });
      const ambulance = await store.findAmbulanceByDriverId(driver.id);
      const assignedRequests = await store.listEmergencyRequests({ assignedDriverId: driver.id });
      const pendingOffer = assignedRequests.find((r) => r.status === 'OFFERED') || null;
      const trips = await store.listTrips({ driverId: driver.id });
      const activeTrip = trips.find((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)) || null;
      const unconfirmedTrip = trips.find((t) => t.status === 'COMPLETED' && !t.driverReadyConfirmed) || null;

      let activeRequest = null;
      let activeHospital = null;
      let requester = null;
      let pickupRoute = null;
      let hospitalRoute = null;

      const focusReqId = activeTrip?.requestId || pendingOffer?.id;
      if (focusReqId) {
        activeRequest = await store.findEmergencyRequestById(focusReqId);
        if (activeRequest) {
          const u = await store.findUserById(activeRequest.requesterId);
          requester = u ? { id: u.id, name: u.name, phone: u.phone } : null;
          if (ambulance?.latitude != null && ambulance?.longitude != null) {
            pickupRoute = await getRouteEstimate(
              { latitude: ambulance.latitude, longitude: ambulance.longitude },
              { latitude: activeRequest.pickupLatitude, longitude: activeRequest.pickupLongitude }
            );
          }
        }
      }
      if (activeTrip?.hospitalId) {
        activeHospital = await store.findHospitalById(activeTrip.hospitalId);
        if (activeHospital && ambulance?.latitude != null) {
          hospitalRoute = await getRouteEstimate(
            { latitude: ambulance.latitude, longitude: ambulance.longitude },
            { latitude: activeHospital.latitude, longitude: activeHospital.longitude }
          );
        }
      }

      const hospitals = await store.listHospitals({ verificationStatus: 'VERIFIED' });
      const notifications = await store.listNotificationsForUser(req.user.id);

      res.json({
        driver,
        ambulance,
        pendingOffer,
        activeTrip,
        unconfirmedTrip,
        activeRequest,
        requester,
        activeHospital,
        pickupRoute,
        hospitalRoute,
        nearbyHospitals: hospitals,
        tripHistory: trips,
        notifications,
      });
    } catch (err) {
      next(err);
    }
  });

  // Toggle Online / Offline availability
  router.post('/availability', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const driver = await store.findDriverByUserId(req.user.id);
      if (!driver || driver.verificationStatus !== 'VERIFIED') {
        return res.status(403).json({ error: 'Only admin-verified drivers can go online' });
      }
      const ambulance = await store.findAmbulanceByDriverId(driver.id);
      if (ambulance?.activeTripId) {
        return res.status(400).json({ error: 'Cannot switch availability while on an active trip' });
      }
      const isOnline = Boolean(req.body?.isOnline);
      const updated = await store.setDriverOnline(driver.id, isOnline);
      dispatchService.emitToRoom('admins', 'admin:ambulance_updated', updated.ambulance);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // REST GPS Location update (Socket.IO is primary, REST works as fallback & for testing)
  router.post('/location', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const lat = Number(req.body?.latitude);
      const lng = Number(req.body?.longitude);
      if (!isValidCoordinate(lat, lng)) {
        return res.status(400).json({ error: 'Valid latitude and longitude required' });
      }
      const driver = await store.findDriverByUserId(req.user.id);
      const ambulance = await store.findAmbulanceByDriverId(driver.id);
      if (!ambulance) return res.status(404).json({ error: 'Ambulance not found' });

      const updated = await store.updateAmbulanceLocation(ambulance.id, {
        latitude: lat,
        longitude: lng,
        isSimulatedGps: Boolean(req.body?.isSimulatedGps),
      });

      const payload = {
        ambulanceId: updated.id,
        driverId: driver.id,
        latitude: updated.latitude,
        longitude: updated.longitude,
        locationUpdatedAt: updated.locationUpdatedAt,
        isSimulatedGps: updated.isSimulatedGps,
      };
      dispatchService.emitToRoom('admins', 'ambulance:location', payload);

      if (updated.activeTripId) {
        const trip = await store.findTripById(updated.activeTripId);
        if (trip) {
          const request = await store.findEmergencyRequestById(trip.requestId);
          if (request) dispatchService.emitToRoom(`user:${request.requesterId}`, 'ambulance:location', payload);
          if (trip.hospitalId) dispatchService.emitToRoom(`hospital:${trip.hospitalId}`, 'ambulance:location', payload);
        }
      }

      res.json({ ambulance: updated });
    } catch (err) {
      next(err);
    }
  });

  // Accept Emergency Offer (Atomic DB update prevents double-assignment)
  router.post('/offers/:requestId/accept', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const driver = await store.findDriverByUserId(req.user.id);
      if (!driver || driver.verificationStatus !== 'VERIFIED') {
        return res.status(403).json({ error: 'Driver is not verified' });
      }
      const ambulance = await store.findAmbulanceByDriverId(driver.id);
      const request = await store.findEmergencyRequestById(req.params.requestId);
      if (!request) return res.status(404).json({ error: 'Emergency request not found' });
      if (request.status !== 'OFFERED' || request.assignedDriverId !== driver.id) {
        return res.status(409).json({ error: 'This offer is no longer assigned to you' });
      }

      const route =
        ambulance.latitude != null
          ? await getRouteEstimate(
              { latitude: ambulance.latitude, longitude: ambulance.longitude },
              { latitude: request.pickupLatitude, longitude: request.pickupLongitude }
            )
          : { distanceKm: 3.0, etaSeconds: 360 };

      const trip = await store.createTrip({
        requestId: request.id,
        driverId: driver.id,
        ambulanceId: ambulance.id,
        status: 'ACCEPTED',
        distanceKm: route.distanceKm,
        etaSeconds: route.etaSeconds,
        fareAmount: request.fareEstimate,
      });

      const lockResult = await store.atomicAssignAmbulance(ambulance.id, trip.id);
      if (!lockResult.assigned) {
        await store.updateTrip(trip.id, { status: 'CANCELLED', cancellationReason: 'Atomic lock failed' });
        return res.status(409).json({ error: 'Ambulance is no longer available' });
      }

      const updatedReq = await store.updateEmergencyRequest(request.id, { status: 'ACCEPTED' });
      await store.addTripStatusLog({
        tripId: trip.id,
        status: 'ACCEPTED',
        actorUserId: req.user.id,
        latitude: ambulance.latitude,
        longitude: ambulance.longitude,
        note: 'Driver accepted emergency offer',
      });

      dispatchService.emitToRoom(`user:${request.requesterId}`, 'request:updated', updatedReq);
      dispatchService.emitToRoom('admins', 'admin:request_updated', updatedReq);

      res.json({ trip, request: updatedReq, ambulance: lockResult.ambulance });
    } catch (err) {
      next(err);
    }
  });

  // Reject Emergency Offer -> automatically cascade to next eligible ambulance
  router.post('/offers/:requestId/reject', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const driver = await store.findDriverByUserId(req.user.id);
      const request = await store.findEmergencyRequestById(req.params.requestId);
      if (!request) return res.status(404).json({ error: 'Emergency request not found' });
      if (request.status !== 'OFFERED' || request.assignedDriverId !== driver.id) {
        return res.status(409).json({ error: 'Offer is not active for this driver' });
      }

      const rejected = Array.from(new Set([...(request.rejectedDriverIds || []), driver.id]));
      const updatedReq = await store.updateEmergencyRequest(request.id, {
        status: 'MATCHING',
        rejectedDriverIds: rejected,
        assignedAmbulanceId: null,
        assignedDriverId: null,
      });

      const nextOffer = await dispatchService.offerNextAmbulance(updatedReq);
      res.json({
        message: 'Offer rejected; reassigned to next eligible ambulance if available.',
        nextOffer: { offered: nextOffer.offered, request: nextOffer.request },
      });
    } catch (err) {
      next(err);
    }
  });

  // Progress Trip Status (validated server-side state machine)
  router.post('/trips/:tripId/status', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const { nextStatus, note } = req.body || {};
      const driver = await store.findDriverByUserId(req.user.id);
      const trip = await store.findTripById(req.params.tripId);
      if (!trip || trip.driverId !== driver.id) {
        return res.status(404).json({ error: 'Trip not found for this driver' });
      }
      if (!canTransitionTrip(trip.status, nextStatus)) {
        return res.status(400).json({ error: `Invalid transition from ${trip.status} to ${nextStatus}` });
      }

      const ambulance = await store.findAmbulanceById(trip.ambulanceId);
      const patch = { status: nextStatus };
      if (nextStatus === 'PATIENT_ONBOARD') patch.patientOnboardAt = new Date().toISOString();
      if (nextStatus === 'ARRIVED_AT_HOSPITAL') patch.arrivedAt = new Date().toISOString();
      if (nextStatus === 'COMPLETED') patch.completedAt = new Date().toISOString();

      let updatedTrip = await store.updateTrip(trip.id, patch);
      await store.addTripStatusLog({
        tripId: trip.id,
        status: nextStatus,
        actorUserId: req.user.id,
        latitude: ambulance?.latitude ?? null,
        longitude: ambulance?.longitude ?? null,
        note: note || `Status changed to ${nextStatus}`,
      });

      let request = await store.findEmergencyRequestById(trip.requestId);
      let reqStatus = nextStatus;

      // When patient is onboard, trigger Smart Hospital Recommendation & notify best hospital
      if (nextStatus === 'PATIENT_ONBOARD' && !updatedTrip.hospitalId) {
        await dispatchService.recommendAndNotifyHospitals(request, { notifyTop: true, tripId: trip.id });
        updatedTrip = await store.findTripById(trip.id);
        if (updatedTrip.hospitalId) reqStatus = 'HOSPITAL_NOTIFIED';
      }

      request = await store.updateEmergencyRequest(request.id, { status: reqStatus });

      dispatchService.emitToRoom(`user:${request.requesterId}`, 'trip:updated', { trip: updatedTrip, request });
      if (updatedTrip.hospitalId) {
        dispatchService.emitToRoom(`hospital:${updatedTrip.hospitalId}`, 'trip:updated', { trip: updatedTrip, request });
      }
      dispatchService.emitToRoom('admins', 'admin:request_updated', request);

      res.json({ trip: updatedTrip, request });
    } catch (err) {
      next(err);
    }
  });

  // Automated Ambulance Availability Management: Driver confirms vehicle ready after trip completion
  router.post('/trips/:tripId/confirm-ready', authenticate(store), requireRole('DRIVER'), async (req, res, next) => {
    try {
      const driver = await store.findDriverByUserId(req.user.id);
      const trip = await store.findTripById(req.params.tripId);
      if (!trip || trip.driverId !== driver.id) {
        return res.status(404).json({ error: 'Trip not found' });
      }
      if (trip.status !== 'COMPLETED') {
        return res.status(400).json({ error: 'Trip must be COMPLETED before confirming vehicle readiness' });
      }

      const updatedTrip = await store.updateTrip(trip.id, { driverReadyConfirmed: true });
      const ambulance = await store.releaseAmbulance(trip.ambulanceId);
      dispatchService.emitToRoom('admins', 'admin:ambulance_updated', ambulance);

      res.json({
        trip: updatedTrip,
        ambulance,
        message: 'Ambulance status automatically restored to AVAILABLE for new emergencies.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
