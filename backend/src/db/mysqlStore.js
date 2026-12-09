import { getMysqlPool } from './mysqlPool.js';
import { maskLicenseNumber, normalizeLicenseNumber } from '../utils/geo.js';

function parseJson(val, fallback = []) {
  if (val == null) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    role: row.role,
    name: row.name,
    phone: row.phone,
    email: row.email,
    passwordHash: row.password_hash,
    status: row.status,
    consentAt: row.consent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDriver(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    licenseNumber: row.license_number,
    licenseMasked: row.license_masked,
    licenseDocRef: row.license_doc_ref,
    rcDocRef: row.rc_doc_ref,
    verificationStatus: row.verification_status,
    verificationRemarks: row.verification_remarks,
    isOnline: Boolean(row.is_online),
    ratingAvg: Number(row.rating_avg),
    tripsCount: Number(row.trips_count),
    warningsCount: Number(row.warnings_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAmbulance(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    driverId: Number(row.driver_id),
    registrationNumber: row.registration_number,
    ambulanceType: row.ambulance_type,
    providerName: row.provider_name,
    equipment: parseJson(row.equipment_json, []),
    availability: row.availability,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    locationUpdatedAt: row.location_updated_at,
    isSimulatedGps: Boolean(row.is_simulated_gps),
    verifiedAt: row.verified_at,
    activeTripId: row.active_trip_id != null ? Number(row.active_trip_id) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapFacility(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    hospitalId: Number(row.hospital_id),
    emergencyBeds: Number(row.emergency_beds),
    icuBeds: Number(row.icu_beds),
    ventilators: Number(row.ventilators),
    traumaCare: Boolean(row.trauma_care),
    cardiacCare: Boolean(row.cardiac_care),
    maternityCare: Boolean(row.maternity_care),
    nicu: Boolean(row.nicu),
    emergencyStatus: row.emergency_status,
    updatedBy: Number(row.updated_by),
    notes: row.notes,
    isDemoData: Boolean(row.is_demo_data),
    updatedAt: row.updated_at,
  };
}

function mapHospital(row, latestFacility = null) {
  if (!row) return null;
  return {
    id: Number(row.id),
    representativeUserId: Number(row.representative_user_id),
    name: row.name,
    registrationNumber: row.registration_number,
    hospitalType: row.hospital_type,
    address: row.address,
    city: row.city,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    phone: row.phone,
    departments: parseJson(row.departments_json, []),
    workingHours: row.working_hours,
    verificationStatus: row.verification_status,
    emergencyStatus: row.emergency_status,
    ratingAvg: Number(row.rating_avg),
    dataSource: row.data_source,
    latestFacility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRequest(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    requesterId: Number(row.requester_id),
    bookingMode: row.booking_mode,
    emergencyType: row.emergency_type,
    priority: row.priority,
    recommendedAmbulanceType: row.recommended_ambulance_type,
    requiredEquipment: parseJson(row.required_equipment_json, []),
    preferredHospitalType: row.preferred_hospital_type,
    pickupLatitude: Number(row.pickup_latitude),
    pickupLongitude: Number(row.pickup_longitude),
    pickupAddress: row.pickup_address,
    description: row.description,
    consentMedicalShare: Boolean(row.consent_medical_share),
    status: row.status,
    fareEstimate: row.fare_estimate != null ? Number(row.fare_estimate) : null,
    assignedAmbulanceId: row.assigned_ambulance_id != null ? Number(row.assigned_ambulance_id) : null,
    assignedDriverId: row.assigned_driver_id != null ? Number(row.assigned_driver_id) : null,
    recommendedHospitalIds: parseJson(row.recommended_hospital_ids_json, []),
    rejectedDriverIds: parseJson(row.rejected_driver_ids_json, []),
    suspiciousFlag: Boolean(row.suspicious_flag),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTrip(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    requestId: Number(row.request_id),
    driverId: Number(row.driver_id),
    ambulanceId: Number(row.ambulance_id),
    hospitalId: row.hospital_id != null ? Number(row.hospital_id) : null,
    hospitalAckStatus: row.hospital_ack_status,
    status: row.status,
    distanceKm: row.distance_km != null ? Number(row.distance_km) : null,
    etaSeconds: row.eta_seconds != null ? Number(row.eta_seconds) : null,
    fareAmount: row.fare_amount != null ? Number(row.fare_amount) : null,
    lateCancelFee: Number(row.late_cancel_fee || 0),
    driverReadyConfirmed: Boolean(row.driver_ready_confirmed),
    cancellationReason: row.cancellation_reason,
    startedAt: row.started_at,
    patientOnboardAt: row.patient_onboard_at,
    arrivedAt: row.arrived_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
  };
}

export function createMysqlStore() {
  const pool = getMysqlPool();

  const store = {
    mode: 'mysql',

    async init() {
      await pool.query('SELECT 1');
    },

    async createUser({ role, name, phone, email, passwordHash, status = 'ACTIVE' }) {
      try {
        const [res] = await pool.query(
          `INSERT INTO users (role, name, phone, email, password_hash, status, consent_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [role, name.trim(), phone ? phone.trim() : null, email ? email.trim().toLowerCase() : null, passwordHash, status]
        );
        return store.findUserById(res.insertId);
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          const dup = new Error('Email or phone already registered');
          dup.statusCode = 409;
          throw dup;
        }
        throw err;
      }
    },

    async findUserByEmailOrPhone(identifier, role = null) {
      const raw = String(identifier || '').trim();
      const lower = raw.toLowerCase();
      const sql = role
        ? 'SELECT * FROM users WHERE (email = ? OR phone = ?) AND role = ? LIMIT 1'
        : 'SELECT * FROM users WHERE (email = ? OR phone = ?) LIMIT 1';
      const params = role ? [lower, raw, role] : [lower, raw];
      const [rows] = await pool.query(sql, params);
      return mapUser(rows[0]);
    },

    async findUserById(id) {
      const [rows] = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [Number(id)]);
      return mapUser(rows[0]);
    },

    async updateUserProfile(id, { name, phone, email }) {
      const user = await store.findUserById(id);
      if (!user) return null;
      await pool.query('UPDATE users SET name = ?, phone = ?, email = ? WHERE id = ?', [
        name || user.name,
        phone !== undefined ? phone : user.phone,
        email !== undefined ? (email ? email.toLowerCase() : null) : user.email,
        Number(id),
      ]);
      return store.findUserById(id);
    },

    async updateUserStatus(id, status) {
      await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, Number(id)]);
      return store.findUserById(id);
    },

    async createDriverWithAmbulance({
      userId,
      licenseNumber,
      licenseMasked,
      licenseDocRef = null,
      rcDocRef = null,
      verificationStatus = 'PENDING',
      isOnline = false,
      ratingAvg = 5.0,
      ambulance,
    }) {
      const cleanLicense = normalizeLicenseNumber(licenseNumber);
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [dRes] = await conn.query(
          `INSERT INTO drivers (user_id, license_number, license_masked, license_doc_ref, rc_doc_ref, verification_status, is_online, rating_avg)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            Number(userId),
            cleanLicense,
            licenseMasked || maskLicenseNumber(cleanLicense),
            licenseDocRef,
            rcDocRef,
            verificationStatus,
            isOnline ? 1 : 0,
            ratingAvg,
          ]
        );
        const driverId = dRes.insertId;
        const [aRes] = await conn.query(
          `INSERT INTO ambulances (driver_id, registration_number, ambulance_type, provider_name, equipment_json, availability, latitude, longitude, location_updated_at, is_simulated_gps, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            driverId,
            ambulance.registrationNumber.trim().toUpperCase(),
            ambulance.ambulanceType || 'BLS',
            ambulance.providerName || 'Independent Operator',
            JSON.stringify(ambulance.equipment || ['stretcher', 'first_aid']),
            ambulance.availability || 'OFFLINE',
            ambulance.latitude ?? null,
            ambulance.longitude ?? null,
            ambulance.latitude != null ? new Date() : null,
            ambulance.isSimulatedGps ? 1 : 0,
            ambulance.verifiedAt ? new Date(ambulance.verifiedAt) : null,
          ]
        );
        await conn.commit();
        const driver = await store.findDriverById(driverId);
        const amb = await store.findAmbulanceById(aRes.insertId);
        return { driver, ambulance: amb };
      } catch (err) {
        await conn.rollback();
        if (err.code === 'ER_DUP_ENTRY') {
          const dup = new Error('Driving license or ambulance registration already exists');
          dup.statusCode = 409;
          throw dup;
        }
        throw err;
      } finally {
        conn.release();
      }
    },

    async findDriverByLicense(licenseNumber) {
      const clean = normalizeLicenseNumber(licenseNumber);
      const [rows] = await pool.query('SELECT * FROM drivers WHERE license_number = ? LIMIT 1', [clean]);
      const driver = mapDriver(rows[0]);
      if (!driver) return null;
      const user = await store.findUserById(driver.userId);
      return { driver, user };
    },

    async findDriverByUserId(userId) {
      const [rows] = await pool.query('SELECT * FROM drivers WHERE user_id = ? LIMIT 1', [Number(userId)]);
      return mapDriver(rows[0]);
    },

    async findDriverById(id) {
      const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ? LIMIT 1', [Number(id)]);
      return mapDriver(rows[0]);
    },

    async listDrivers(filter = {}) {
      const sql = filter.verificationStatus
        ? `SELECT d.*, u.name, u.phone, u.email, u.status AS user_status
           FROM drivers d JOIN users u ON u.id = d.user_id
           WHERE d.verification_status = ? ORDER BY d.created_at DESC`
        : `SELECT d.*, u.name, u.phone, u.email, u.status AS user_status
           FROM drivers d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC`;
      const [rows] = await pool.query(sql, filter.verificationStatus ? [filter.verificationStatus] : []);
      const results = [];
      for (const r of rows) {
        const amb = await store.findAmbulanceByDriverId(r.id);
        results.push({
          ...mapDriver(r),
          name: r.name,
          phone: r.phone,
          email: r.email,
          userStatus: r.user_status,
          ambulance: amb,
        });
      }
      return results;
    },

    async verifyDriver(driverId, { verificationStatus, remarks = null }) {
      const driver = await store.findDriverById(driverId);
      if (!driver) return null;
      await pool.query('UPDATE drivers SET verification_status = ?, verification_remarks = ? WHERE id = ?', [
        verificationStatus,
        remarks,
        Number(driverId),
      ]);
      const userStatus =
        verificationStatus === 'VERIFIED' ? 'ACTIVE' : verificationStatus === 'REJECTED' ? 'REJECTED' : 'PENDING_VERIFICATION';
      await pool.query('UPDATE users SET status = ? WHERE id = ?', [userStatus, driver.userId]);
      if (verificationStatus === 'VERIFIED') {
        await pool.query('UPDATE ambulances SET verified_at = NOW() WHERE driver_id = ?', [Number(driverId)]);
      } else {
        await pool.query("UPDATE ambulances SET verified_at = NULL, availability = 'OFFLINE' WHERE driver_id = ?", [
          Number(driverId),
        ]);
        await pool.query('UPDATE drivers SET is_online = 0 WHERE id = ?', [Number(driverId)]);
      }
      return store.findDriverById(driverId);
    },

    async setDriverOnline(driverId, isOnline) {
      await pool.query('UPDATE drivers SET is_online = ? WHERE id = ?', [isOnline ? 1 : 0, Number(driverId)]);
      await pool.query(
        'UPDATE ambulances SET availability = ? WHERE driver_id = ? AND active_trip_id IS NULL',
        [isOnline ? 'AVAILABLE' : 'OFFLINE', Number(driverId)]
      );
      const driver = await store.findDriverById(driverId);
      const ambulance = await store.findAmbulanceByDriverId(driverId);
      return { driver, ambulance };
    },

    async listCandidateAmbulances() {
      const [rows] = await pool.query(
        `SELECT a.*, u.id AS driver_user_id, u.name AS driver_name, u.phone AS driver_phone, u.status AS user_status,
                d.verification_status AS driver_verification_status, d.is_online AS driver_is_online, d.rating_avg AS driver_rating_avg
         FROM ambulances a
         JOIN drivers d ON d.id = a.driver_id
         JOIN users u ON u.id = d.user_id`
      );
      return rows.map((r) => ({
        ...mapAmbulance(r),
        driverUserId: Number(r.driver_user_id),
        driverName: r.driver_name,
        driverPhone: r.driver_phone,
        userStatus: r.user_status,
        driverVerificationStatus: r.driver_verification_status,
        driverIsOnline: Boolean(r.driver_is_online),
        driverRatingAvg: Number(r.driver_rating_avg),
      }));
    },

    async listAllAmbulances() {
      return store.listCandidateAmbulances();
    },

    async findAmbulanceByDriverId(driverId) {
      const [rows] = await pool.query('SELECT * FROM ambulances WHERE driver_id = ? LIMIT 1', [Number(driverId)]);
      return mapAmbulance(rows[0]);
    },

    async findAmbulanceById(id) {
      const [rows] = await pool.query('SELECT * FROM ambulances WHERE id = ? LIMIT 1', [Number(id)]);
      return mapAmbulance(rows[0]);
    },

    async updateAmbulanceLocation(ambulanceId, { latitude, longitude, isSimulatedGps = false }) {
      await pool.query(
        'UPDATE ambulances SET latitude = ?, longitude = ?, location_updated_at = NOW(), is_simulated_gps = ? WHERE id = ?',
        [latitude, longitude, isSimulatedGps ? 1 : 0, Number(ambulanceId)]
      );
      return store.findAmbulanceById(ambulanceId);
    },

    async atomicAssignAmbulance(ambulanceId, tripId) {
      const [res] = await pool.query(
        `UPDATE ambulances
         SET availability = 'BUSY', active_trip_id = ?
         WHERE id = ? AND availability = 'AVAILABLE' AND active_trip_id IS NULL`,
        [Number(tripId), Number(ambulanceId)]
      );
      if (res.affectedRows === 0) {
        return { assigned: false, ambulance: null };
      }
      const ambulance = await store.findAmbulanceById(ambulanceId);
      return { assigned: true, ambulance };
    },

    async releaseAmbulance(ambulanceId) {
      const amb = await store.findAmbulanceById(ambulanceId);
      if (!amb) return null;
      const driver = await store.findDriverById(amb.driverId);
      const nextAvail = driver?.isOnline ? 'AVAILABLE' : 'OFFLINE';
      await pool.query('UPDATE ambulances SET active_trip_id = NULL, availability = ? WHERE id = ?', [
        nextAvail,
        Number(ambulanceId),
      ]);
      return store.findAmbulanceById(ambulanceId);
    },

    async setAmbulanceAvailability(ambulanceId, availability) {
      await pool.query('UPDATE ambulances SET availability = ? WHERE id = ?', [availability, Number(ambulanceId)]);
      return store.findAmbulanceById(ambulanceId);
    },

    async createHospitalWithFacility({
      representativeUserId,
      name,
      registrationNumber,
      hospitalType = 'PRIVATE',
      address,
      latitude,
      longitude,
      phone,
      departments = ['Emergency'],
      verificationStatus = 'PENDING',
      emergencyStatus = 'OPEN',
      ratingAvg = 4.2,
      dataSource = 'SELF_REGISTERED',
      facility = {},
    }) {
      try {
        const [res] = await pool.query(
          `INSERT INTO hospitals
           (representative_user_id, name, registration_number, hospital_type, address, city, latitude, longitude, phone, departments_json, verification_status, emergency_status, rating_avg, data_source)
           VALUES (?, ?, ?, ?, ?, 'Indore', ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            Number(representativeUserId),
            name.trim(),
            registrationNumber.trim().toUpperCase(),
            hospitalType,
            address.trim(),
            Number(latitude),
            Number(longitude),
            phone.trim(),
            JSON.stringify(departments),
            verificationStatus,
            emergencyStatus,
            ratingAvg,
            dataSource,
          ]
        );
        const hospitalId = res.insertId;
        await store.updateHospitalFacility(hospitalId, representativeUserId, {
          emergencyBeds: facility.emergencyBeds ?? 5,
          icuBeds: facility.icuBeds ?? 2,
          ventilators: facility.ventilators ?? 1,
          traumaCare: Boolean(facility.traumaCare),
          cardiacCare: Boolean(facility.cardiacCare),
          maternityCare: Boolean(facility.maternityCare),
          nicu: Boolean(facility.nicu),
          emergencyStatus: facility.emergencyStatus || emergencyStatus,
          notes: facility.notes || 'Initial facility profile',
          isDemoData: Boolean(facility.isDemoData),
        });
        return store.findHospitalById(hospitalId);
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          const dup = new Error('Hospital registration number already exists');
          dup.statusCode = 409;
          throw dup;
        }
        throw err;
      }
    },

    async findHospitalByUserId(userId) {
      const [rows] = await pool.query('SELECT * FROM hospitals WHERE representative_user_id = ? LIMIT 1', [
        Number(userId),
      ]);
      if (!rows[0]) return null;
      return store.findHospitalById(rows[0].id);
    },

    async findHospitalById(id) {
      const [rows] = await pool.query('SELECT * FROM hospitals WHERE id = ? LIMIT 1', [Number(id)]);
      if (!rows[0]) return null;
      const [fRows] = await pool.query(
        'SELECT * FROM hospital_facilities WHERE hospital_id = ? ORDER BY updated_at DESC LIMIT 1',
        [Number(id)]
      );
      return mapHospital(rows[0], mapFacility(fRows[0]));
    },

    async listHospitals(filter = {}) {
      const sql = filter.verificationStatus
        ? 'SELECT * FROM hospitals WHERE verification_status = ? ORDER BY name ASC'
        : 'SELECT * FROM hospitals ORDER BY name ASC';
      const [rows] = await pool.query(sql, filter.verificationStatus ? [filter.verificationStatus] : []);
      const results = [];
      for (const r of rows) {
        const [fRows] = await pool.query(
          'SELECT * FROM hospital_facilities WHERE hospital_id = ? ORDER BY updated_at DESC LIMIT 1',
          [r.id]
        );
        results.push(mapHospital(r, mapFacility(fRows[0])));
      }
      return results;
    },

    async verifyHospital(hospitalId, { verificationStatus }) {
      const hosp = await store.findHospitalById(hospitalId);
      if (!hosp) return null;
      await pool.query('UPDATE hospitals SET verification_status = ? WHERE id = ?', [
        verificationStatus,
        Number(hospitalId),
      ]);
      const userStatus =
        verificationStatus === 'VERIFIED' ? 'ACTIVE' : verificationStatus === 'REJECTED' ? 'REJECTED' : 'PENDING_VERIFICATION';
      await pool.query('UPDATE users SET status = ? WHERE id = ?', [userStatus, hosp.representativeUserId]);
      return store.findHospitalById(hospitalId);
    },

    async updateHospitalFacility(hospitalId, updatedBy, payload) {
      const hosp = await store.findHospitalById(hospitalId);
      if (!hosp) return null;
      if (payload.emergencyStatus) {
        await pool.query('UPDATE hospitals SET emergency_status = ? WHERE id = ?', [
          payload.emergencyStatus,
          Number(hospitalId),
        ]);
      }
      const [res] = await pool.query(
        `INSERT INTO hospital_facilities
         (hospital_id, emergency_beds, icu_beds, ventilators, trauma_care, cardiac_care, maternity_care, nicu, emergency_status, updated_by, notes, is_demo_data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(hospitalId),
          Number(payload.emergencyBeds ?? 0),
          Number(payload.icuBeds ?? 0),
          Number(payload.ventilators ?? 0),
          payload.traumaCare ? 1 : 0,
          payload.cardiacCare ? 1 : 0,
          payload.maternityCare ? 1 : 0,
          payload.nicu ? 1 : 0,
          payload.emergencyStatus || hosp.emergencyStatus,
          Number(updatedBy),
          payload.notes || null,
          payload.isDemoData ? 1 : 0,
        ]
      );
      const [rows] = await pool.query('SELECT * FROM hospital_facilities WHERE id = ?', [res.insertId]);
      return mapFacility(rows[0]);
    },

    async getMedicalHistory(userId) {
      const [rows] = await pool.query('SELECT * FROM medical_history WHERE user_id = ? LIMIT 1', [Number(userId)]);
      if (!rows[0]) return null;
      const r = rows[0];
      return {
        id: Number(r.id),
        userId: Number(r.user_id),
        bloodGroup: r.blood_group,
        allergies: parseJson(r.allergies_json, []),
        chronicConditions: parseJson(r.chronic_conditions_json, []),
        medications: parseJson(r.medications_json, []),
        pastSurgeries: parseJson(r.past_surgeries_json, []),
        emergencyContactName: r.emergency_contact_name,
        emergencyContactPhone: r.emergency_contact_phone,
        updatedAt: r.updated_at,
      };
    },

    async upsertMedicalHistory(userId, payload) {
      await pool.query(
        `INSERT INTO medical_history
         (user_id, blood_group, allergies_json, chronic_conditions_json, medications_json, past_surgeries_json, emergency_contact_name, emergency_contact_phone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           blood_group = VALUES(blood_group),
           allergies_json = VALUES(allergies_json),
           chronic_conditions_json = VALUES(chronic_conditions_json),
           medications_json = VALUES(medications_json),
           past_surgeries_json = VALUES(past_surgeries_json),
           emergency_contact_name = VALUES(emergency_contact_name),
           emergency_contact_phone = VALUES(emergency_contact_phone)`,
        [
          Number(userId),
          payload.bloodGroup || null,
          JSON.stringify(payload.allergies || []),
          JSON.stringify(payload.chronicConditions || []),
          JSON.stringify(payload.medications || []),
          JSON.stringify(payload.pastSurgeries || []),
          payload.emergencyContactName || null,
          payload.emergencyContactPhone || null,
        ]
      );
      return store.getMedicalHistory(userId);
    },

    async createEmergencyRequest(payload) {
      const [res] = await pool.query(
        `INSERT INTO emergency_requests
         (requester_id, booking_mode, emergency_type, priority, recommended_ambulance_type, required_equipment_json, preferred_hospital_type,
          pickup_latitude, pickup_longitude, pickup_address, description, consent_medical_share, status, fare_estimate,
          assigned_ambulance_id, assigned_driver_id, recommended_hospital_ids_json, rejected_driver_ids_json, suspicious_flag)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(payload.requesterId),
          payload.bookingMode || 'NORMAL',
          payload.emergencyType || 'GENERAL',
          payload.priority || 'NORMAL',
          payload.recommendedAmbulanceType || 'BLS',
          JSON.stringify(payload.requiredEquipment || ['stretcher']),
          payload.preferredHospitalType || 'ANY',
          Number(payload.pickupLatitude),
          Number(payload.pickupLongitude),
          payload.pickupAddress || 'Indore GPS Location',
          payload.description || null,
          payload.consentMedicalShare ? 1 : 0,
          payload.status || 'REQUESTED',
          payload.fareEstimate ?? null,
          payload.assignedAmbulanceId ?? null,
          payload.assignedDriverId ?? null,
          JSON.stringify(payload.recommendedHospitalIds || []),
          JSON.stringify(payload.rejectedDriverIds || []),
          payload.suspiciousFlag ? 1 : 0,
        ]
      );
      return store.findEmergencyRequestById(res.insertId);
    },

    async findEmergencyRequestById(id) {
      const [rows] = await pool.query('SELECT * FROM emergency_requests WHERE id = ? LIMIT 1', [Number(id)]);
      return mapRequest(rows[0]);
    },

    async listEmergencyRequests(filter = {}) {
      const clauses = [];
      const params = [];
      if (filter.requesterId) {
        clauses.push('requester_id = ?');
        params.push(Number(filter.requesterId));
      }
      if (filter.assignedDriverId) {
        clauses.push('assigned_driver_id = ?');
        params.push(Number(filter.assignedDriverId));
      }
      if (filter.status) {
        clauses.push('status = ?');
        params.push(filter.status);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const [rows] = await pool.query(`SELECT * FROM emergency_requests ${where} ORDER BY created_at DESC`, params);
      return rows.map(mapRequest);
    },

    async updateEmergencyRequest(id, patch) {
      const mapCols = {
        status: 'status',
        fareEstimate: 'fare_estimate',
        assignedAmbulanceId: 'assigned_ambulance_id',
        assignedDriverId: 'assigned_driver_id',
        recommendedHospitalIds: ['recommended_hospital_ids_json', true],
        rejectedDriverIds: ['rejected_driver_ids_json', true],
        suspiciousFlag: ['suspicious_flag', 'bool'],
      };
      const sets = [];
      const params = [];
      for (const [key, val] of Object.entries(patch)) {
        const spec = mapCols[key];
        if (!spec) continue;
        if (Array.isArray(spec)) {
          sets.push(`${spec[0]} = ?`);
          params.push(spec[1] === 'bool' ? (val ? 1 : 0) : JSON.stringify(val));
        } else {
          sets.push(`${spec} = ?`);
          params.push(val);
        }
      }
      if (!sets.length) return store.findEmergencyRequestById(id);
      params.push(Number(id));
      await pool.query(`UPDATE emergency_requests SET ${sets.join(', ')} WHERE id = ?`, params);
      return store.findEmergencyRequestById(id);
    },

    async createTrip(payload) {
      const [res] = await pool.query(
        `INSERT INTO trips
         (request_id, driver_id, ambulance_id, hospital_id, hospital_ack_status, status, distance_km, eta_seconds, fare_amount, late_cancel_fee, driver_ready_confirmed, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(payload.requestId),
          Number(payload.driverId),
          Number(payload.ambulanceId),
          payload.hospitalId ? Number(payload.hospitalId) : null,
          payload.hospitalAckStatus || 'NONE',
          payload.status || 'ACCEPTED',
          payload.distanceKm ?? null,
          payload.etaSeconds ?? null,
          payload.fareAmount ?? null,
          Number(payload.lateCancelFee || 0),
          payload.driverReadyConfirmed ? 1 : 0,
          payload.completedAt ? new Date(payload.completedAt) : null,
        ]
      );
      return store.findTripById(res.insertId);
    },

    async findTripById(id) {
      const [rows] = await pool.query('SELECT * FROM trips WHERE id = ? LIMIT 1', [Number(id)]);
      return mapTrip(rows[0]);
    },

    async findTripByRequestId(requestId) {
      const [rows] = await pool.query('SELECT * FROM trips WHERE request_id = ? LIMIT 1', [Number(requestId)]);
      return mapTrip(rows[0]);
    },

    async listTrips(filter = {}) {
      const clauses = [];
      const params = [];
      if (filter.driverId) {
        clauses.push('driver_id = ?');
        params.push(Number(filter.driverId));
      }
      if (filter.hospitalId) {
        clauses.push('hospital_id = ?');
        params.push(Number(filter.hospitalId));
      }
      if (filter.status) {
        clauses.push('status = ?');
        params.push(filter.status);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const [rows] = await pool.query(`SELECT * FROM trips ${where} ORDER BY started_at DESC`, params);
      return rows.map(mapTrip);
    },

    async updateTrip(id, patch) {
      const mapCols = {
        hospitalId: 'hospital_id',
        hospitalAckStatus: 'hospital_ack_status',
        status: 'status',
        distanceKm: 'distance_km',
        etaSeconds: 'eta_seconds',
        fareAmount: 'fare_amount',
        lateCancelFee: 'late_cancel_fee',
        driverReadyConfirmed: ['driver_ready_confirmed', 'bool'],
        cancellationReason: 'cancellation_reason',
        patientOnboardAt: ['patient_onboard_at', 'date'],
        arrivedAt: ['arrived_at', 'date'],
        completedAt: ['completed_at', 'date'],
      };
      const sets = [];
      const params = [];
      for (const [key, val] of Object.entries(patch)) {
        const spec = mapCols[key];
        if (!spec) continue;
        if (Array.isArray(spec)) {
          sets.push(`${spec[0]} = ?`);
          params.push(spec[1] === 'bool' ? (val ? 1 : 0) : val ? new Date(val) : null);
        } else {
          sets.push(`${spec} = ?`);
          params.push(val);
        }
      }
      if (!sets.length) return store.findTripById(id);
      params.push(Number(id));
      await pool.query(`UPDATE trips SET ${sets.join(', ')} WHERE id = ?`, params);
      return store.findTripById(id);
    },

    async addTripStatusLog({ tripId, status, actorUserId, latitude = null, longitude = null, note = null }) {
      const [res] = await pool.query(
        'INSERT INTO trip_status_logs (trip_id, status, actor_user_id, latitude, longitude, note) VALUES (?, ?, ?, ?, ?, ?)',
        [Number(tripId), status, Number(actorUserId), latitude, longitude, note]
      );
      const [rows] = await pool.query('SELECT * FROM trip_status_logs WHERE id = ?', [res.insertId]);
      const r = rows[0];
      return {
        id: Number(r.id),
        tripId: Number(r.trip_id),
        status: r.status,
        actorUserId: Number(r.actor_user_id),
        latitude: r.latitude != null ? Number(r.latitude) : null,
        longitude: r.longitude != null ? Number(r.longitude) : null,
        note: r.note,
        createdAt: r.created_at,
      };
    },

    async listTripStatusLogs(tripId) {
      const [rows] = await pool.query('SELECT * FROM trip_status_logs WHERE trip_id = ? ORDER BY created_at ASC', [
        Number(tripId),
      ]);
      return rows.map((r) => ({
        id: Number(r.id),
        tripId: Number(r.trip_id),
        status: r.status,
        actorUserId: Number(r.actor_user_id),
        latitude: r.latitude != null ? Number(r.latitude) : null,
        longitude: r.longitude != null ? Number(r.longitude) : null,
        note: r.note,
        createdAt: r.created_at,
      }));
    },

    async createShareLink({ requestId, tokenHash, expiresAt }) {
      const [res] = await pool.query(
        'INSERT INTO share_links (request_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [Number(requestId), tokenHash, new Date(expiresAt)]
      );
      return { id: res.insertId, requestId: Number(requestId), tokenHash, expiresAt };
    },

    async findShareLinkByTokenHash(tokenHash) {
      const [rows] = await pool.query(
        'SELECT * FROM share_links WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1',
        [tokenHash]
      );
      if (!rows[0]) return null;
      return {
        id: Number(rows[0].id),
        requestId: Number(rows[0].request_id),
        tokenHash: rows[0].token_hash,
        expiresAt: rows[0].expires_at,
      };
    },

    async createNotification({ recipientUserId = null, roleRoom = null, type, title, body, payload = null }) {
      const [res] = await pool.query(
        'INSERT INTO notifications (recipient_user_id, role_room, type, title, body, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
        [recipientUserId ? Number(recipientUserId) : null, roleRoom, type, title, body, payload ? JSON.stringify(payload) : null]
      );
      return { id: res.insertId, recipientUserId, roleRoom, type, title, body, payload, readAt: null, createdAt: new Date() };
    },

    async listNotificationsForUser(userId, roleRoom = null) {
      const [rows] = await pool.query(
        'SELECT * FROM notifications WHERE recipient_user_id = ? OR (? IS NOT NULL AND role_room = ?) ORDER BY created_at DESC LIMIT 50',
        [Number(userId), roleRoom, roleRoom]
      );
      return rows.map((r) => ({
        id: Number(r.id),
        recipientUserId: r.recipient_user_id ? Number(r.recipient_user_id) : null,
        roleRoom: r.role_room,
        type: r.type,
        title: r.title,
        body: r.body,
        payload: parseJson(r.payload_json, null),
        readAt: r.read_at,
        createdAt: r.created_at,
      }));
    },

    async markNotificationRead(id, userId) {
      await pool.query('UPDATE notifications SET read_at = NOW() WHERE id = ? AND recipient_user_id = ?', [
        Number(id),
        Number(userId),
      ]);
      return { id: Number(id), readAt: new Date() };
    },

    async createComplaint(payload) {
      const [res] = await pool.query(
        'INSERT INTO complaints (submitted_by, target_type, target_id, trip_id, category, description) VALUES (?, ?, ?, ?, ?, ?)',
        [
          Number(payload.submittedBy),
          payload.targetType || 'SYSTEM',
          payload.targetId ? Number(payload.targetId) : null,
          payload.tripId ? Number(payload.tripId) : null,
          payload.category,
          payload.description,
        ]
      );
      const [rows] = await pool.query('SELECT * FROM complaints WHERE id = ?', [res.insertId]);
      return rows[0];
    },

    async listComplaints(filter = {}) {
      const clauses = [];
      const params = [];
      if (filter.submittedBy) {
        clauses.push('submitted_by = ?');
        params.push(Number(filter.submittedBy));
      }
      if (filter.status) {
        clauses.push('status = ?');
        params.push(filter.status);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const [rows] = await pool.query(`SELECT * FROM complaints ${where} ORDER BY created_at DESC`, params);
      return rows.map((r) => ({
        id: Number(r.id),
        submittedBy: Number(r.submitted_by),
        targetType: r.target_type,
        targetId: r.target_id ? Number(r.target_id) : null,
        tripId: r.trip_id ? Number(r.trip_id) : null,
        category: r.category,
        description: r.description,
        status: r.status,
        assignedAdminId: r.assigned_admin_id ? Number(r.assigned_admin_id) : null,
        resolution: r.resolution,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      }));
    },

    async resolveComplaint(id, { status = 'RESOLVED', assignedAdminId, resolution }) {
      await pool.query(
        'UPDATE complaints SET status = ?, assigned_admin_id = ?, resolution = ?, resolved_at = NOW() WHERE id = ?',
        [status, Number(assignedAdminId), resolution, Number(id)]
      );
      const [rows] = await pool.query('SELECT * FROM complaints WHERE id = ?', [Number(id)]);
      return rows[0] || null;
    },

    async createRating(payload) {
      try {
        const [res] = await pool.query(
          'INSERT INTO ratings (trip_id, from_user_id, to_entity_type, to_entity_id, score, review) VALUES (?, ?, ?, ?, ?, ?)',
          [
            Number(payload.tripId),
            Number(payload.fromUserId),
            payload.toEntityType,
            Number(payload.toEntityId),
            Number(payload.score),
            payload.review || null,
          ]
        );
        return { id: res.insertId, ...payload };
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          const dup = new Error('You have already rated this entity for this trip');
          dup.statusCode = 409;
          throw dup;
        }
        throw err;
      }
    },

    async addAuditLog({ actorUserId = null, actorRole = null, action, resourceType, resourceId = null, details = null }) {
      await pool.query(
        'INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, resource_id, details_json) VALUES (?, ?, ?, ?, ?, ?)',
        [
          actorUserId ? Number(actorUserId) : null,
          actorRole,
          action,
          resourceType,
          resourceId != null ? String(resourceId) : null,
          details ? JSON.stringify(details) : null,
        ]
      );
    },

    async listAuditLogs(limit = 50) {
      const [rows] = await pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?', [Number(limit)]);
      return rows.map((r) => ({
        id: Number(r.id),
        actorUserId: r.actor_user_id ? Number(r.actor_user_id) : null,
        actorRole: r.actor_role,
        action: r.action,
        resourceType: r.resource_type,
        resourceId: r.resource_id,
        details: parseJson(r.details_json, null),
        createdAt: r.created_at,
      }));
    },

    async listUsers() {
      const [rows] = await pool.query(
        'SELECT id, role, name, phone, email, status, consent_at, created_at, updated_at FROM users ORDER BY created_at DESC'
      );
      return rows.map(mapUser);
    },

    async getAdminAnalytics() {
      const [[userCounts]] = await pool.query(
        "SELECT SUM(role = 'USER') AS users FROM users"
      );
      const [[driverCounts]] = await pool.query(
        "SELECT COUNT(*) AS drivers, SUM(verification_status = 'VERIFIED') AS verifiedDrivers FROM drivers"
      );
      const [[ambCounts]] = await pool.query(
        `SELECT COUNT(*) AS ambulances,
                SUM(availability = 'AVAILABLE') AS availableAmbulances,
                SUM(availability = 'BUSY') AS busyAmbulances,
                SUM(availability = 'OFFLINE') AS offlineAmbulances
         FROM ambulances`
      );
      const [[hospCounts]] = await pool.query(
        "SELECT COUNT(*) AS hospitals, SUM(verification_status = 'VERIFIED') AS verifiedHospitals FROM hospitals"
      );
      const [[reqCounts]] = await pool.query(
        `SELECT SUM(status NOT IN ('COMPLETED', 'CANCELLED', 'EXPIRED')) AS activeRequests,
                SUM(status = 'CANCELLED') AS cancelledRequests
         FROM emergency_requests`
      );
      const [[tripCounts]] = await pool.query(
        `SELECT SUM(status = 'COMPLETED') AS completedTrips,
                AVG(CASE WHEN status = 'COMPLETED' THEN eta_seconds / 60 END) AS avgEtaMinutes
         FROM trips`
      );
      const [catRows] = await pool.query(
        'SELECT emergency_type, COUNT(*) AS cnt FROM emergency_requests GROUP BY emergency_type'
      );
      const byCategory = {};
      for (const r of catRows) {
        byCategory[r.emergency_type] = Number(r.cnt);
      }

      return {
        totals: {
          users: Number(userCounts.users || 0),
          drivers: Number(driverCounts.drivers || 0),
          verifiedDrivers: Number(driverCounts.verifiedDrivers || 0),
          ambulances: Number(ambCounts.ambulances || 0),
          availableAmbulances: Number(ambCounts.availableAmbulances || 0),
          busyAmbulances: Number(ambCounts.busyAmbulances || 0),
          hospitals: Number(hospCounts.hospitals || 0),
          verifiedHospitals: Number(hospCounts.verifiedHospitals || 0),
          activeRequests: Number(reqCounts.activeRequests || 0),
          completedTrips: Number(tripCounts.completedTrips || 0),
          cancelledRequests: Number(reqCounts.cancelledRequests || 0),
          avgEtaMinutes: Number(Number(tripCounts.avgEtaMinutes || 0).toFixed(1)),
        },
        byCategory,
        ambulanceUtilization: {
          AVAILABLE: Number(ambCounts.availableAmbulances || 0),
          BUSY: Number(ambCounts.busyAmbulances || 0),
          OFFLINE: Number(ambCounts.offlineAmbulances || 0),
        },
      };
    },
  };

  return store;
}
