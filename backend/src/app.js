import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { createDispatchService } from './services/dispatchService.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { createDriverRoutes } from './routes/driverRoutes.js';
import { createHospitalRoutes } from './routes/hospitalRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp(store, { ioRef = { current: null }, disableRateLimit = false } = {}) {
  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  if (!disableRateLimit) {
    const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true });
    app.use('/api/auth', authLimiter);
  }

  const dispatchService = createDispatchService(store, ioRef);

  // Public health & Indore public hospital directory endpoint (verified hospitals only)
  app.get('/api/health', async (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Smart Ambulance System (RapidAid - Indore)',
      dbMode: store.mode,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/hospitals/public', async (_req, res, next) => {
    try {
      const hospitals = await store.listHospitals({ verificationStatus: 'VERIFIED' });
      res.json({ hospitals });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', createAuthRoutes(store));
  app.use('/api/user', createUserRoutes(store, dispatchService));
  app.use('/api/driver', createDriverRoutes(store, dispatchService));
  app.use('/api/hospital', createHospitalRoutes(store, dispatchService));
  app.use('/api/admin', createAdminRoutes(store, dispatchService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, dispatchService };
}
