import express from 'express';
import bcrypt from 'bcryptjs';
import { authenticate, signToken } from '../middleware/auth.js';
import { isValidCoordinate, maskLicenseNumber, normalizeLicenseNumber } from '../utils/geo.js';

export function createAuthRoutes(store) {
  const router = express.Router();

  function safeUser(user) {
    if (!user) return null;
    const { passwordHash, ...rest } = user;
    return rest;
  }

  // 1. Patient / Emergency Requester Registration
  router.post('/register/user', async (req, res, next) => {
    try {
      const { name, phone, email, password } = req.body || {};
      if (!name || (!phone && !email) || !password || String(password).length < 6) {
        return res.status(400).json({ error: 'Name, phone or email, and password (min 6 chars) are required' });
      }
      const passwordHash = await bcrypt.hash(String(password), 10);
      const user = await store.createUser({
        role: 'USER',
        name,
        phone,
        email,
        passwordHash,
        status: 'ACTIVE',
      });
      await store.addAuditLog({
        actorUserId: user.id,
        actorRole: 'USER',
        action: 'REGISTER_USER',
        resourceType: 'user',
        resourceId: user.id,
      });
      res.status(201).json({ token: signToken(user), user: safeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  // 2. Ambulance Driver Registration (requires Admin verification before accepting requests)
  router.post('/register/driver', async (req, res, next) => {
    try {
      const {
        name,
        phone,
        email,
        password,
        licenseNumber,
        registrationNumber,
        ambulanceType = 'BLS',
        providerName,
        equipment = ['stretcher', 'first_aid', 'oxygen'],
      } = req.body || {};

      if (!name || !phone || !password || String(password).length < 6 || !licenseNumber || !registrationNumber) {
        return res.status(400).json({
          error: 'Name, phone, password (min 6 chars), driving license number, and vehicle registration number are required',
        });
      }
      if (!['BLS', 'ALS'].includes(ambulanceType)) {
        return res.status(400).json({ error: 'ambulanceType must be BLS or ALS' });
      }

      const passwordHash = await bcrypt.hash(String(password), 10);
      const user = await store.createUser({
        role: 'DRIVER',
        name,
        phone,
        email: email || null,
        passwordHash,
        status: 'PENDING_VERIFICATION',
      });

      const cleanLicense = normalizeLicenseNumber(licenseNumber);
      const { driver, ambulance } = await store.createDriverWithAmbulance({
        userId: user.id,
        licenseNumber: cleanLicense,
        licenseMasked: maskLicenseNumber(cleanLicense),
        verificationStatus: 'PENDING',
        isOnline: false,
        ambulance: {
          registrationNumber,
          ambulanceType,
          providerName,
          equipment,
          availability: 'OFFLINE',
          latitude: 22.7196,
          longitude: 75.8577,
          isSimulatedGps: true,
        },
      });

      await store.addAuditLog({
        actorUserId: user.id,
        actorRole: 'DRIVER',
        action: 'REGISTER_DRIVER',
        resourceType: 'driver',
        resourceId: driver.id,
      });

      res.status(201).json({
        token: signToken(user),
        user: safeUser(user),
        driver,
        ambulance,
        message: 'Driver registered. Admin verification is required before going online or accepting emergencies.',
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Hospital Registration (requires Admin verification)
  router.post('/register/hospital', async (req, res, next) => {
    try {
      const {
        repName,
        phone,
        email,
        password,
        hospitalName,
        registrationNumber,
        hospitalType = 'PRIVATE',
        address,
        latitude,
        longitude,
        departments = ['Emergency'],
      } = req.body || {};

      const lat = Number(latitude);
      const lng = Number(longitude);
      if (
        !repName ||
        !email ||
        !password ||
        String(password).length < 6 ||
        !hospitalName ||
        !registrationNumber ||
        !address ||
        !isValidCoordinate(lat, lng)
      ) {
        return res.status(400).json({
          error: 'Representative details, email, password, hospital name, registration number, address, and valid coordinates are required',
        });
      }

      const passwordHash = await bcrypt.hash(String(password), 10);
      const user = await store.createUser({
        role: 'HOSPITAL',
        name: repName,
        phone,
        email,
        passwordHash,
        status: 'PENDING_VERIFICATION',
      });

      const hospital = await store.createHospitalWithFacility({
        representativeUserId: user.id,
        name: hospitalName,
        registrationNumber,
        hospitalType: ['GOVT', 'PRIVATE'].includes(hospitalType) ? hospitalType : 'PRIVATE',
        address,
        latitude: lat,
        longitude: lng,
        phone: phone || '0731-0000000',
        departments,
        verificationStatus: 'PENDING',
        emergencyStatus: 'OPEN',
        dataSource: 'SELF_REGISTERED',
      });

      await store.addAuditLog({
        actorUserId: user.id,
        actorRole: 'HOSPITAL',
        action: 'REGISTER_HOSPITAL',
        resourceType: 'hospital',
        resourceId: hospital.id,
      });

      res.status(201).json({
        token: signToken(user),
        user: safeUser(user),
        hospital,
        message: 'Hospital registered. Pending admin verification.',
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Unified Login (Drivers MUST authenticate with Driving License Number + Password)
  router.post('/login', async (req, res, next) => {
    try {
      const { role = 'USER', identifier, licenseNumber, password } = req.body || {};
      if (!password) {
        return res.status(400).json({ error: 'Password is required' });
      }

      let user = null;
      let driver = null;

      if (role === 'DRIVER') {
        const lic = licenseNumber || identifier;
        if (!lic) {
          return res.status(400).json({ error: 'Driving License Number and Password are required for driver login' });
        }
        const found = await store.findDriverByLicense(lic);
        if (!found || !found.user) {
          return res.status(401).json({ error: 'Invalid driving license number or password' });
        }
        driver = found.driver;
        user = found.user;
      } else {
        if (!identifier) {
          return res.status(400).json({ error: 'Email or phone number is required' });
        }
        user = await store.findUserByEmailOrPhone(identifier, role);
        if (!user) {
          return res.status(401).json({ error: 'Invalid credentials' });
        }
      }

      const valid = await bcrypt.compare(String(password), user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      if (user.status === 'SUSPENDED' || user.status === 'REJECTED') {
        return res.status(403).json({ error: `Account is ${user.status}` });
      }

      const token = signToken(user);
      const profileExtra = {};
      if (user.role === 'DRIVER') {
        profileExtra.driver = driver || (await store.findDriverByUserId(user.id));
        if (profileExtra.driver) {
          profileExtra.ambulance = await store.findAmbulanceByDriverId(profileExtra.driver.id);
        }
      } else if (user.role === 'HOSPITAL') {
        profileExtra.hospital = await store.findHospitalByUserId(user.id);
      }

      await store.addAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN',
        resourceType: 'user',
        resourceId: user.id,
      });

      res.json({
        token,
        user: safeUser(user),
        ...profileExtra,
      });
    } catch (err) {
      next(err);
    }
  });

  // 5. Current authenticated profile
  router.get('/me', authenticate(store, { allowPending: true }), async (req, res, next) => {
    try {
      const user = await store.findUserById(req.user.id);
      const extra = {};
      if (user.role === 'DRIVER') {
        extra.driver = await store.findDriverByUserId(user.id);
        if (extra.driver) {
          extra.ambulance = await store.findAmbulanceByDriverId(extra.driver.id);
        }
      } else if (user.role === 'HOSPITAL') {
        extra.hospital = await store.findHospitalByUserId(user.id);
      }
      res.json({ user: safeUser(user), ...extra });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
