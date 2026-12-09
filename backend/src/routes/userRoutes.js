import crypto from 'node:crypto';
import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { determineRecommendedAmbulanceType, getRequiredEquipment } from '../services/allocationService.js';
import { rankHospitals } from '../services/hospitalScoringService.js';
import { getRouteEstimate } from '../services/routingService.js';
import { estimateFare, isValidCoordinate } from '../utils/geo.js';
import { evaluateUserCancellation } from '../utils/stateMachine.js';

export function createUserRoutes(store, dispatchService) {
  const router = express.Router();

  // Public family tracking endpoint via expiring share token
  router.get('/track/:token', async (req, res, next) => {
    try {
      const tokenHash = crypto.createHash('sha256').update(String(req.params.token)).digest('hex');
      const link = await store.findShareLinkByTokenHash(tokenHash);
      if (!link || new Date(link.expiresAt) < new Date()) {
        return res.status(404).json({ error: 'Tracking link expired or invalid' });
      }
      const request = await store.findEmergencyRequestById(link.requestId);
      if (!request) return res.status(404).json({ error: 'Emergency request not found' });
      const trip = await store.findTripByRequestId(request.id);
      const ambulance = request.assignedAmbulanceId ? await store.findAmbulanceById(request.assignedAmbulanceId) : null;
      const hospital = trip?.hospitalId ? await store.findHospitalById(trip.hospitalId) : null;

      res.json({
        request: {
          id: request.id,
          emergencyType: request.emergencyType,
          status: request.status,
          pickupLatitude: request.pickupLatitude,
          pickupLongitude: request.pickupLongitude,
          pickupAddress: request.pickupAddress,
        },
        trip: trip
          ? {
              id: trip.id,
              status: trip.status,
              etaSeconds: trip.etaSeconds,
              distanceKm: trip.distanceKm,
            }
          : null,
        ambulance: ambulance
          ? {
              registrationNumber: ambulance.registrationNumber,
              ambulanceType: ambulance.ambulanceType,
              latitude: ambulance.latitude,
              longitude: ambulance.longitude,
              locationUpdatedAt: ambulance.locationUpdatedAt,
              isSimulatedGps: ambulance.isSimulatedGps,
            }
          : null,
        hospital: hospital
          ? {
              id: hospital.id,
              name: hospital.name,
              address: hospital.address,
              latitude: hospital.latitude,
              longitude: hospital.longitude,
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Preview fare & hospital recommendations before submitting normal booking
  router.post('/preview', authenticate(store), requireRole('USER', 'ADMIN'), async (req, res, next) => {
    try {
      const {
        pickupLatitude,
        pickupLongitude,
        emergencyType = 'GENERAL',
        priority = 'NORMAL',
        preferredAmbulanceType = null,
        preferredHospitalType = 'ANY',
      } = req.body || {};

      const lat = Number(pickupLatitude);
      const lng = Number(pickupLongitude);
      if (!isValidCoordinate(lat, lng)) {
        return res.status(400).json({ error: 'Valid pickupLatitude and pickupLongitude are required' });
      }

      const recommendedType = determineRecommendedAmbulanceType({
        emergencyType,
        priority,
        requestedType: preferredAmbulanceType,
      });
      const hospitals = await store.listHospitals({ verificationStatus: 'VERIFIED' });
      const rankedHospitals = rankHospitals(hospitals, {
        pickupLatitude: lat,
        pickupLongitude: lng,
        emergencyType,
        preferredHospitalType,
      });

      const blsFare = estimateFare({ ambulanceType: 'BLS', distanceKm: 5, priority });
      const alsFare = estimateFare({ ambulanceType: 'ALS', distanceKm: 5, priority });

      res.json({
        recommendedAmbulanceType: recommendedType,
        requiredEquipment: getRequiredEquipment(emergencyType),
        fareOptions: { BLS: blsFare, ALS: alsFare },
        recommendedHospitals: rankedHospitals.slice(0, 5),
      });
    } catch (err) {
      next(err);
    }
  });

  // Separate Medical History (User's own)
  router.get('/medical-history', authenticate(store), requireRole('USER'), async (req, res, next) => {
    try {
      const mh = await store.getMedicalHistory(req.user.id);
      res.json({ medicalHistory: mh });
    } catch (err) {
      next(err);
    }
  });

  router.put('/medical-history', authenticate(store), requireRole('USER'), async (req, res, next) => {
    try {
      const mh = await store.upsertMedicalHistory(req.user.id, req.body || {});
      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'USER',
        action: 'UPDATE_MEDICAL_HISTORY',
        resourceType: 'medical_history',
        resourceId: mh.id,
      });
      res.json({ medicalHistory: mh });
    } catch (err) {
      next(err);
    }
  });

  // Create Normal Booking or Emergency SOS Request
  router.post('/requests', authenticate(store), requireRole('USER', 'ADMIN'), async (req, res, next) => {
    try {
      const {
        bookingMode = 'NORMAL',
        emergencyType = 'GENERAL',
        priority,
        preferredAmbulanceType = null,
        preferredHospitalType = 'ANY',
        pickupLatitude,
        pickupLongitude,
        pickupAddress = 'Indore GPS Location',
        description = '',
        consentMedicalShare = false,
      } = req.body || {};

      const lat = Number(pickupLatitude);
      const lng = Number(pickupLongitude);
      if (!isValidCoordinate(lat, lng)) {
        return res.status(400).json({ error: 'Valid pickupLatitude and pickupLongitude are required' });
      }

      const effectivePriority = bookingMode === 'SOS' ? 'CRITICAL' : priority || 'NORMAL';
      const recommendedType = determineRecommendedAmbulanceType({
        emergencyType,
        priority: effectivePriority,
        requestedType: preferredAmbulanceType,
      });
      const requiredEquipment = getRequiredEquipment(emergencyType);

      // Duplicate/suspicious check: flag if user already has >2 open active requests
      const existing = await store.listEmergencyRequests({ requesterId: req.user.id });
      const activeCount = existing.filter((r) => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status)).length;
      const suspiciousFlag = activeCount >= 2;

      const created = await store.createEmergencyRequest({
        requesterId: req.user.id,
        bookingMode: bookingMode === 'SOS' ? 'SOS' : 'NORMAL',
        emergencyType,
        priority: effectivePriority,
        recommendedAmbulanceType: recommendedType,
        requiredEquipment,
        preferredHospitalType,
        pickupLatitude: lat,
        pickupLongitude: lng,
        pickupAddress,
        description,
        consentMedicalShare: Boolean(consentMedicalShare),
        status: 'MATCHING',
        suspiciousFlag,
      });

      const rankedHospitals = await dispatchService.recommendAndNotifyHospitals(created, { notifyTop: false });
      const dispatch = await dispatchService.offerNextAmbulance(created);

      res.status(201).json({
        request: dispatch.request,
        offeredCandidate: dispatch.candidate,
        recommendedHospitals: rankedHospitals.slice(0, 5),
        suspiciousFlag,
      });
    } catch (err) {
      next(err);
    }
  });

  // List User's Emergency Requests with Trip, Ambulance, Driver, and Recommended Hospital details
  router.get('/requests', authenticate(store), requireRole('USER'), async (req, res, next) => {
    try {
      const requests = await store.listEmergencyRequests({ requesterId: req.user.id });
      const enriched = [];
      for (const r of requests) {
        const trip = await store.findTripByRequestId(r.id);
        const ambulance = r.assignedAmbulanceId ? await store.findAmbulanceById(r.assignedAmbulanceId) : null;
        const driver = r.assignedDriverId ? await store.findDriverById(r.assignedDriverId) : null;
        const driverUser = driver ? await store.findUserById(driver.userId) : null;
        const hospital = trip?.hospitalId ? await store.findHospitalById(trip.hospitalId) : null;
        const logs = trip ? await store.listTripStatusLogs(trip.id) : [];

        let routeToPickup = null;
        let routeToHospital = null;
        if (ambulance?.latitude != null && ambulance?.longitude != null && ['ACCEPTED', 'DRIVER_EN_ROUTE', 'OFFERED'].includes(r.status)) {
          routeToPickup = await getRouteEstimate(
            { latitude: ambulance.latitude, longitude: ambulance.longitude },
            { latitude: r.pickupLatitude, longitude: r.pickupLongitude }
          );
        }
        if (hospital && ['PATIENT_ONBOARD', 'HOSPITAL_NOTIFIED', 'HOSPITAL_ACCEPTED', 'ARRIVED_AT_HOSPITAL'].includes(r.status)) {
          const origin =
            ambulance?.latitude != null
              ? { latitude: ambulance.latitude, longitude: ambulance.longitude }
              : { latitude: r.pickupLatitude, longitude: r.pickupLongitude };
          routeToHospital = await getRouteEstimate(origin, {
            latitude: hospital.latitude,
            longitude: hospital.longitude,
          });
        }

        enriched.push({
          ...r,
          trip,
          tripLogs: logs,
          ambulance,
          driver: driver
            ? {
                id: driver.id,
                name: driverUser?.name,
                phone: driverUser?.phone,
                licenseMasked: driver.licenseMasked,
                ratingAvg: driver.ratingAvg,
              }
            : null,
          hospital,
          routeToPickup,
          routeToHospital,
        });
      }
      res.json({ requests: enriched });
    } catch (err) {
      next(err);
    }
  });

  // Cancel Request (enforces server-side state & late cancellation fee rules)
  router.post('/requests/:id/cancel', authenticate(store), requireRole('USER', 'ADMIN'), async (req, res, next) => {
    try {
      const request = await store.findEmergencyRequestById(req.params.id);
      if (!request) return res.status(404).json({ error: 'Emergency request not found' });
      if (req.user.role !== 'ADMIN' && request.requesterId !== req.user.id) {
        return res.status(403).json({ error: 'Cannot cancel another user’s request' });
      }

      const trip = await store.findTripByRequestId(request.id);
      const effectiveState = trip ? trip.status : request.status;
      const evaluation = evaluateUserCancellation(effectiveState);
      if (!evaluation.allowed) {
        return res.status(400).json({ error: evaluation.reason });
      }

      const updatedReq = await store.updateEmergencyRequest(request.id, { status: 'CANCELLED' });
      if (trip) {
        await store.updateTrip(trip.id, {
          status: 'CANCELLED',
          lateCancelFee: evaluation.lateFee,
          cancellationReason: req.body?.reason || 'Cancelled by requester',
        });
        await store.addTripStatusLog({
          tripId: trip.id,
          status: 'CANCELLED',
          actorUserId: req.user.id,
          note: evaluation.reason,
        });
        await store.releaseAmbulance(trip.ambulanceId);
      }

      if (request.assignedDriverId) {
        dispatchService.emitToRoom(`driver:${request.assignedDriverId}`, 'trip:cancelled', {
          requestId: request.id,
          reason: req.body?.reason || 'Cancelled by user',
        });
      }
      dispatchService.emitToRoom('admins', 'admin:request_updated', updatedReq);

      res.json({
        request: updatedReq,
        lateCancelFee: evaluation.lateFee,
        message: evaluation.reason,
      });
    } catch (err) {
      next(err);
    }
  });

  // Create Family Share Link
  router.post('/requests/:id/share', authenticate(store), requireRole('USER'), async (req, res, next) => {
    try {
      const request = await store.findEmergencyRequestById(req.params.id);
      if (!request || request.requesterId !== req.user.id) {
        return res.status(404).json({ error: 'Request not found' });
      }
      const rawToken = crypto.randomBytes(18).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
      await store.createShareLink({ requestId: request.id, tokenHash, expiresAt });
      res.status(201).json({ shareToken: rawToken, sharePath: `/track/${rawToken}`, expiresAt });
    } catch (err) {
      next(err);
    }
  });

  // Notifications, Ratings, Complaints
  router.get('/notifications', authenticate(store), async (req, res, next) => {
    try {
      const notifications = await store.listNotificationsForUser(req.user.id);
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  router.post('/ratings', authenticate(store), requireRole('USER'), async (req, res, next) => {
    try {
      const { tripId, toEntityType, toEntityId, score, review } = req.body || {};
      if (!tripId || !['DRIVER', 'HOSPITAL'].includes(toEntityType) || !toEntityId || score < 1 || score > 5) {
        return res.status(400).json({ error: 'Valid tripId, toEntityType, toEntityId, and score (1-5) required' });
      }
      const trip = await store.findTripById(tripId);
      if (!trip || trip.status !== 'COMPLETED') {
        return res.status(400).json({ error: 'Ratings are allowed only on completed trips' });
      }
      const rating = await store.createRating({
        tripId,
        fromUserId: req.user.id,
        toEntityType,
        toEntityId,
        score,
        review,
      });
      res.status(201).json({ rating });
    } catch (err) {
      next(err);
    }
  });

  router.post('/complaints', authenticate(store), async (req, res, next) => {
    try {
      const { targetType = 'SYSTEM', targetId, tripId, category, description } = req.body || {};
      if (!category || !description) {
        return res.status(400).json({ error: 'category and description are required' });
      }
      const complaint = await store.createComplaint({
        submittedBy: req.user.id,
        targetType,
        targetId,
        tripId,
        category,
        description,
      });
      res.status(201).json({ complaint });
    } catch (err) {
      next(err);
    }
  });

  router.get('/complaints', authenticate(store), async (req, res, next) => {
    try {
      const complaints = await store.listComplaints({ submittedBy: req.user.id });
      res.json({ complaints });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
