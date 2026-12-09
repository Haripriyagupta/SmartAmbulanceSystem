import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

/**
 * Authenticate Bearer JWT and verify the account exists and is not SUSPENDED/REJECTED.
 */
export function authenticate(store, { allowPending = false } = {}) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
      if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      let payload;
      try {
        payload = verifyToken(token);
      } catch {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }

      const user = await store.findUserById(payload.sub);
      if (!user) {
        return res.status(401).json({ error: 'Account not found' });
      }
      if (user.status === 'SUSPENDED' || user.status === 'REJECTED') {
        return res.status(403).json({ error: `Account is ${user.status}` });
      }
      if (!allowPending && user.status === 'PENDING_VERIFICATION') {
        return res.status(403).json({
          error: 'Account pending administrator verification',
          code: 'PENDING_VERIFICATION',
        });
      }

      req.user = {
        id: user.id,
        role: user.role,
        name: user.name,
        email: user.email,
        phone: user.phone,
        status: user.status,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this role' });
    }
    next();
  };
}
