import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';

export function createAdminRoutes(store, dispatchService) {
  const router = express.Router();

  router.use(authenticate(store), requireRole('ADMIN'));

  // Dashboard Overview, Live Map Snapshot, and Chart.js Analytics
  router.get('/overview', async (req, res, next) => {
    try {
      const [analytics, ambulances, hospitals, drivers, requests, trips, complaints, users, auditLogs] =
        await Promise.all([
          store.getAdminAnalytics(),
          store.listAllAmbulances(),
          store.listHospitals(),
          store.listDrivers(),
          store.listEmergencyRequests(),
          store.listTrips(),
          store.listComplaints(),
          store.listUsers(),
          store.listAuditLogs(40),
        ]);

      res.json({
        analytics,
        ambulances,
        hospitals,
        drivers,
        requests,
        trips,
        complaints,
        users,
        auditLogs,
      });
    } catch (err) {
      next(err);
    }
  });

  // Verify or Reject Driver Account + Driving License
  router.post('/drivers/:driverId/verify', async (req, res, next) => {
    try {
      const { verificationStatus, remarks } = req.body || {};
      if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(verificationStatus)) {
        return res.status(400).json({ error: 'verificationStatus must be VERIFIED, REJECTED, or PENDING' });
      }
      const updated = await store.verifyDriver(req.params.driverId, { verificationStatus, remarks });
      if (!updated) return res.status(404).json({ error: 'Driver not found' });

      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: `DRIVER_${verificationStatus}`,
        resourceType: 'driver',
        resourceId: updated.id,
        details: { remarks },
      });

      dispatchService.emitToRoom(`driver:${updated.id}`, 'driver:verified', updated);
      res.json({ driver: updated });
    } catch (err) {
      next(err);
    }
  });

  // Verify or Reject Hospital Account
  router.post('/hospitals/:hospitalId/verify', async (req, res, next) => {
    try {
      const { verificationStatus } = req.body || {};
      if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(verificationStatus)) {
        return res.status(400).json({ error: 'verificationStatus must be VERIFIED, REJECTED, or PENDING' });
      }
      const updated = await store.verifyHospital(req.params.hospitalId, { verificationStatus });
      if (!updated) return res.status(404).json({ error: 'Hospital not found' });

      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: `HOSPITAL_${verificationStatus}`,
        resourceType: 'hospital',
        resourceId: updated.id,
      });

      res.json({ hospital: updated });
    } catch (err) {
      next(err);
    }
  });

  // Suspend or Reactivate User Account
  router.post('/users/:userId/status', async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
        return res.status(400).json({ error: 'status must be ACTIVE or SUSPENDED' });
      }
      const updated = await store.updateUserStatus(req.params.userId, status);
      if (!updated) return res.status(404).json({ error: 'User not found' });

      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: `USER_${status}`,
        resourceType: 'user',
        resourceId: updated.id,
      });
      const { passwordHash, ...safe } = updated;
      res.json({ user: safe });
    } catch (err) {
      next(err);
    }
  });

  // Resolve or Dismiss Complaint
  router.post('/complaints/:id/resolve', async (req, res, next) => {
    try {
      const { status = 'RESOLVED', resolution } = req.body || {};
      if (!['IN_REVIEW', 'RESOLVED', 'DISMISSED'].includes(status) || !resolution) {
        return res.status(400).json({ error: 'Valid status and resolution required' });
      }
      const updated = await store.resolveComplaint(req.params.id, {
        status,
        assignedAdminId: req.user.id,
        resolution,
      });
      if (!updated) return res.status(404).json({ error: 'Complaint not found' });

      await store.addAuditLog({
        actorUserId: req.user.id,
        actorRole: 'ADMIN',
        action: 'RESOLVE_COMPLAINT',
        resourceType: 'complaint',
        resourceId: updated.id,
      });
      res.json({ complaint: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
