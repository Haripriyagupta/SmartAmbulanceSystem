import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { rankHospitals } from '../services/hospitalScoringService.js';

export function createHospitalRoutes(store, dispatchService) {
  const router = express.Router();

  router.get('/dashboard', authenticate(store, { allowPending: true }), requireRole('HOSPITAL'), async (req, res, next) => {
    try {
      const hospital = await store.findHospitalByUserId(req.user.id);
      if (!hospital) return res.status(404).json({ error: 'Hospital profile not found' });

      const trips = await store.listTrips({ hospitalId: hospital.id });
      const enrichedTrips = [];
      for (const t of trips) {
        const request = await store.findEmergencyRequestById(t.requestId);
        const ambulance = await store.findAmbulanceById(t.ambulanceId);
        const driver = await store.findDriverById(t.driverId);
        const driverUser = driver ? await store.findUserById(driver.userId) : null;
        enrichedTrips.push({
          ...t,
          request: request
            ? {
                id: request.id,
                emergencyType: request.emergencyType,
                priority: request.priority,
                consentMedicalShare: request.consentMedicalShare,
                pickupAddress: request.pickupAddress,
                description: request.description,
              }
            : null,
          ambulance,
          driverName: driverUser?.name,
          driverPhone: driverUser?.phone,
        });
      }

      const notifications = await store.listNotificationsForUser(req.user.id);
      res.json({ hospital, incomingTrips: enrichedTrips, notifications });
    } catch (err) {
      next(err);
    }
  });

  // Update Hospital Bed & Specialty Facility Availability (records staff identity & timestamp)
  router.put('/facilities', authenticate(store), requireRole('HOSPITAL'), async (req, res, next) => {
    try {
      const hospital = await store.findHospitalByUserId(req.user.id);
      if (!hospital) return res.status(404).json({ error: 'Hospital profile not found' });

      const snapshot = await store.updateHospitalFacility(hospital.id, req.user.id, {
        ...req.body,
        isDemoData: false,
      });

      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'HOSPITAL',
        action: 'UPDATE_HOSPITAL_FACILITIES',
        resourceType: 'hospital',
        resourceId: hospital.id,
        details: {
          emergencyStatus: snapshot.emergencyStatus,
          emergencyBeds: snapshot.emergencyBeds,
          icuBeds: snapshot.icuBeds,
        },
      });

      dispatchService.emitToRoom('admins', 'admin:hospital_updated', { hospitalId: hospital.id, snapshot });
      res.json({ facilitySnapshot: snapshot });
    } catch (err) {
      next(err);
    }
  });

  // Acknowledge or Decline Incoming Pre-Arrival Ambulance Notification
  router.post('/trips/:tripId/acknowledge', authenticate(store), requireRole('HOSPITAL'), async (req, res, next) => {
    try {
      const { decision, note } = req.body || {};
      if (!['ACCEPTED', 'DECLINED'].includes(decision)) {
        return res.status(400).json({ error: 'decision must be ACCEPTED or DECLINED' });
      }
      const hospital = await store.findHospitalByUserId(req.user.id);
      const trip = await store.findTripById(req.params.tripId);
      if (!trip || trip.hospitalId !== hospital.id) {
        return res.status(404).json({ error: 'Incoming trip not found for this hospital' });
      }

      const request = await store.findEmergencyRequestById(trip.requestId);
      const updatedTrip = await store.updateTrip(trip.id, { hospitalAckStatus: decision });
      await store.addTripStatusLog({
        tripId: trip.id,
        status: decision === 'ACCEPTED' ? 'HOSPITAL_ACCEPTED' : 'HOSPITAL_DECLINED',
        actorUserId: req.user.id,
        note: note || `Hospital ${decision.toLowerCase()} pre-arrival notification`,
      });

      if (decision === 'ACCEPTED') {
        const updatedReq = await store.updateEmergencyRequest(request.id, { status: 'HOSPITAL_ACCEPTED' });
        dispatchService.emitToRoom(`user:${request.requesterId}`, 'trip:updated', { trip: updatedTrip, request: updatedReq });
        dispatchService.emitToRoom(`driver:${trip.driverId}`, 'trip:updated', { trip: updatedTrip, request: updatedReq });
        return res.json({ trip: updatedTrip, request: updatedReq });
      }

      // If declined, automatically route to next highest-ranked verified hospital
      const allHospitals = await store.listHospitals({ verificationStatus: 'VERIFIED' });
      const candidates = rankHospitals(
        allHospitals.filter((h) => h.id !== hospital.id),
        {
          pickupLatitude: request.pickupLatitude,
          pickupLongitude: request.pickupLongitude,
          emergencyType: request.emergencyType,
          preferredHospitalType: request.preferredHospitalType,
        }
      );

      let reassignedHospital = null;
      if (candidates.length > 0) {
        reassignedHospital = candidates[0];
        await store.updateTrip(trip.id, {
          hospitalId: reassignedHospital.hospitalId,
          hospitalAckStatus: 'NOTIFIED',
        });
        await store.updateEmergencyRequest(request.id, { status: 'HOSPITAL_NOTIFIED' });
        await store.createNotification({
          recipientUserId: reassignedHospital.representativeUserId,
          type: 'INCOMING_AMBULANCE',
          title: `Reassigned Incoming ${request.emergencyType} Ambulance`,
          body: `Previous hospital declined; ambulance diverted here.`,
          payload: { tripId: trip.id, requestId: request.id },
        });
        dispatchService.emitToRoom(`hospital:${reassignedHospital.hospitalId}`, 'hospital:incoming', {
          tripId: trip.id,
          requestId: request.id,
        });
      } else {
        await store.updateEmergencyRequest(request.id, { status: 'HOSPITAL_DECLINED' });
      }

      const latestTrip = await store.findTripById(trip.id);
      const latestReq = await store.findEmergencyRequestById(request.id);
      dispatchService.emitToRoom(`user:${request.requesterId}`, 'trip:updated', { trip: latestTrip, request: latestReq });
      dispatchService.emitToRoom(`driver:${trip.driverId}`, 'trip:updated', { trip: latestTrip, request: latestReq });

      res.json({ trip: latestTrip, request: latestReq, reassignedHospital });
    } catch (err) {
      next(err);
    }
  });

  // Consent-gated patient medical summary for active incoming trip (audited)
  router.get('/trips/:tripId/medical-summary', authenticate(store), requireRole('HOSPITAL'), async (req, res, next) => {
    try {
      const hospital = await store.findHospitalByUserId(req.user.id);
      const trip = await store.findTripById(req.params.tripId);
      if (!trip || trip.hospitalId !== hospital.id) {
        return res.status(404).json({ error: 'Trip not found for this hospital' });
      }
      if (['COMPLETED', 'CANCELLED'].includes(trip.status)) {
        return res.status(403).json({ error: 'Medical summary access is limited to active trips' });
      }
      const request = await store.findEmergencyRequestById(trip.requestId);
      if (!request?.consentMedicalShare) {
        return res.status(403).json({ error: 'Patient did not consent to share medical history' });
      }

      const medicalHistory = await store.getMedicalHistory(request.requesterId);
      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'HOSPITAL',
        action: 'VIEW_CONSENTED_MEDICAL_HISTORY',
        resourceType: 'trip',
        resourceId: trip.id,
        details: { hospitalId: hospital.id, requesterId: request.requesterId },
      });

      res.json({ medicalHistory });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
