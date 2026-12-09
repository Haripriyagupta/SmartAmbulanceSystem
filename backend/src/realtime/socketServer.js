import { Server } from 'socket.io';
import { verifyToken } from '../middleware/auth.js';
import { isValidCoordinate } from '../utils/geo.js';

/**
 * Authenticated Socket.IO Gateway.
 * Rooms are assigned server-side after JWT verification:
 *   - user:<userId>
 *   - driver:<driverId>
 *   - hospital:<hospitalId>
 *   - admins
 */
export function attachSocketServer(httpServer, store, { corsOrigin }) {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST'],
    },
  });

  // Track last GPS broadcast per driver to throttle high-frequency updates
  const lastGpsBroadcast = new Map();

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Socket authentication required'));
      }
      const decoded = verifyToken(token);
      const user = await store.findUserById(decoded.sub);
      if (!user || user.status === 'SUSPENDED' || user.status === 'REJECTED') {
        return next(new Error('Unauthorized account'));
      }

      socket.data.user = { id: user.id, role: user.role, name: user.name };
      if (user.role === 'DRIVER') {
        const driver = await store.findDriverByUserId(user.id);
        socket.data.driverId = driver?.id || null;
      } else if (user.role === 'HOSPITAL') {
        const hospital = await store.findHospitalByUserId(user.id);
        socket.data.hospitalId = hospital?.id || null;
      }
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    const { user, driverId, hospitalId } = socket.data;
    socket.join(`user:${user.id}`);
    if (user.role === 'DRIVER' && driverId) {
      socket.join(`driver:${driverId}`);
    } else if (user.role === 'HOSPITAL' && hospitalId) {
      socket.join(`hospital:${hospitalId}`);
    } else if (user.role === 'ADMIN') {
      socket.join('admins');
    }

    socket.on('driver:location', async (data) => {
      if (user.role !== 'DRIVER' || !driverId) return;
      const lat = Number(data?.latitude);
      const lng = Number(data?.longitude);
      if (!isValidCoordinate(lat, lng)) return;

      // Throttle to at most 1 update every 1.5s per driver
      const nowMs = Date.now();
      const prevMs = lastGpsBroadcast.get(driverId) || 0;
      if (nowMs - prevMs < 1500) return;
      lastGpsBroadcast.set(driverId, nowMs);

      try {
        const ambulance = await store.findAmbulanceByDriverId(driverId);
        if (!ambulance) return;
        const updated = await store.updateAmbulanceLocation(ambulance.id, {
          latitude: lat,
          longitude: lng,
          isSimulatedGps: Boolean(data?.isSimulatedGps),
        });

        const payload = {
          ambulanceId: updated.id,
          driverId,
          latitude: updated.latitude,
          longitude: updated.longitude,
          locationUpdatedAt: updated.locationUpdatedAt,
          isSimulatedGps: updated.isSimulatedGps,
        };

        io.to('admins').emit('ambulance:location', payload);
        if (updated.activeTripId) {
          const trip = await store.findTripById(updated.activeTripId);
          if (trip) {
            const req = await store.findEmergencyRequestById(trip.requestId);
            if (req) io.to(`user:${req.requesterId}`).emit('ambulance:location', payload);
            if (trip.hospitalId) io.to(`hospital:${trip.hospitalId}`).emit('ambulance:location', payload);
          }
        }
      } catch {
        // Keep socket loop resilient
      }
    });
  });

  return io;
}
