/**
 * Seed MySQL 8.0 database with curated Indore demo hospitals, ambulances,
 * drivers, patient accounts, and admin account.
 *
 * Usage:
 *   npm --prefix backend run seed
 */
import bcrypt from 'bcryptjs';
import { createMysqlStore } from './mysqlStore.js';
import { closeMysqlPool } from './mysqlPool.js';
import { DEMO_PASSWORD_PLAIN, SEED_HOSPITALS, SEED_USERS } from './seedData.js';
import { maskLicenseNumber, normalizeLicenseNumber } from '../utils/geo.js';

async function runSeed() {
  const store = createMysqlStore();
  await store.init();
  const hash = await bcrypt.hash(DEMO_PASSWORD_PLAIN, 10);

  for (const u of SEED_USERS) {
    const existing = await store.findUserByEmailOrPhone(u.email, u.role);
    if (existing) continue;

    const created = await store.createUser({
      role: u.role,
      name: u.name,
      phone: u.phone,
      email: u.email,
      passwordHash: hash,
      status: u.status,
    });

    if (u.role === 'DRIVER') {
      await store.createDriverWithAmbulance({
        userId: created.id,
        licenseNumber: normalizeLicenseNumber(u.licenseNumber),
        licenseMasked: maskLicenseNumber(u.licenseNumber),
        verificationStatus: u.verificationStatus,
        isOnline: u.isOnline,
        ratingAvg: u.ratingAvg,
        ambulance: {
          ...u.ambulance,
          isSimulatedGps: true,
          verifiedAt: u.verificationStatus === 'VERIFIED' ? new Date().toISOString() : null,
        },
      });
    }
  }

  for (const h of SEED_HOSPITALS) {
    const existingRep = await store.findUserByEmailOrPhone(h.repEmail, 'HOSPITAL');
    if (existingRep) continue;

    const rep = await store.createUser({
      role: 'HOSPITAL',
      name: h.repName,
      phone: h.repPhone,
      email: h.repEmail,
      passwordHash: hash,
      status: h.verificationStatus === 'VERIFIED' ? 'ACTIVE' : 'PENDING_VERIFICATION',
    });

    await store.createHospitalWithFacility({
      representativeUserId: rep.id,
      name: h.name,
      registrationNumber: h.registrationNumber,
      hospitalType: h.hospitalType,
      address: h.address,
      latitude: h.latitude,
      longitude: h.longitude,
      phone: h.phone,
      departments: h.departments,
      verificationStatus: h.verificationStatus,
      emergencyStatus: h.emergencyStatus,
      ratingAvg: h.ratingAvg,
      dataSource: 'DEMO_SEED',
      facility: { ...h.facility, isDemoData: true },
    });
  }

  console.log('MySQL seed completed. Demo password for all accounts:', DEMO_PASSWORD_PLAIN);
  await closeMysqlPool();
}

runSeed().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await closeMysqlPool();
  process.exit(1);
});
