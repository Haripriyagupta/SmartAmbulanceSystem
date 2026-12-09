import bcrypt from 'bcryptjs';
import { maskLicenseNumber, normalizeLicenseNumber } from '../utils/geo.js';
import { DEMO_PASSWORD_PLAIN, SEED_HOSPITALS, SEED_USERS } from './seedData.js';

export function createMemoryStore() {
  const state = {
    seq: {
      users: 1,
      drivers: 1,
      ambulances: 1,
      hospitals: 1,
      hospitalFacilities: 1,
      medicalHistory: 1,
      emergencyRequests: 1,
      trips: 1,
      tripStatusLogs: 1,
      shareLinks: 1,
      notifications: 1,
      complaints: 1,
      ratings: 1,
      auditLogs: 1,
    },
    users: [],
    drivers: [],
    ambulances: [],
    hospitals: [],
    hospitalFacilities: [],
    medicalHistory: [],
    emergencyRequests: [],
    trips: [],
    tripStatusLogs: [],
    shareLinks: [],
    notifications: [],
    complaints: [],
    ratings: [],
    auditLogs: [],
  };

  let initialized = false;

  const nextId = (key) => state.seq[key]++;

  const store = {
    mode: 'memory',

    async init() {
      if (initialized) return;
      initialized = true;

      const demoHash = await bcrypt.hash(DEMO_PASSWORD_PLAIN, 8);
      const userByKey = {};

      for (const u of SEED_USERS) {
        const created = await store.createUser({
          role: u.role,
          name: u.name,
          phone: u.phone,
          email: u.email,
          passwordHash: demoHash,
          status: u.status,
        });
        userByKey[u.key] = created;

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

      if (userByKey.patient1) {
        await store.upsertMedicalHistory(userByKey.patient1.id, {
          bloodGroup: 'O+',
          allergies: ['Penicillin'],
          chronicConditions: ['Mild Hypertension'],
          medications: ['Amlodipine 5mg'],
          pastSurgeries: [],
          emergencyContactName: 'Priya Verma',
          emergencyContactPhone: '9826099991',
        });
      }

      const seededHospitals = [];
      for (const h of SEED_HOSPITALS) {
        const rep = await store.createUser({
          role: 'HOSPITAL',
          name: h.repName,
          phone: h.repPhone,
          email: h.repEmail,
          passwordHash: demoHash,
          status: h.verificationStatus === 'VERIFIED' ? 'ACTIVE' : 'PENDING_VERIFICATION',
        });
        const hosp = await store.createHospitalWithFacility({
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
        seededHospitals.push(hosp);
      }

      // Seed 4 completed historical trips + 1 sample complaint for Admin Chart.js analytics
      if (userByKey.patient1 && userByKey.patient2 && seededHospitals.length >= 3) {
        const driver1 = await store.findDriverByUserId(userByKey.driver1.id);
        const amb1 = await store.findAmbulanceByDriverId(driver1.id);
        const driver2 = await store.findDriverByUserId(userByKey.driver2.id);
        const amb2 = await store.findAmbulanceByDriverId(driver2.id);

        const samples = [
          {
            requesterId: userByKey.patient1.id,
            bookingMode: 'SOS',
            emergencyType: 'CARDIAC',
            priority: 'CRITICAL',
            recommendedAmbulanceType: 'ALS',
            pickupLatitude: 22.7251,
            pickupLongitude: 75.8861,
            pickupAddress: 'Palasia Square, Indore',
            driver: driver1,
            amb: amb1,
            hosp: seededHospitals[1],
            distanceKm: 2.4,
            etaSeconds: 360,
            fareAmount: 934,
          },
          {
            requesterId: userByKey.patient2.id,
            bookingMode: 'NORMAL',
            emergencyType: 'ACCIDENT',
            priority: 'HIGH',
            recommendedAmbulanceType: 'BLS',
            pickupLatitude: 22.7488,
            pickupLongitude: 75.8965,
            pickupAddress: 'Vijay Nagar, Indore',
            driver: driver2,
            amb: amb2,
            hosp: seededHospitals[2],
            distanceKm: 3.1,
            etaSeconds: 420,
            fareAmount: 518,
          },
          {
            requesterId: userByKey.patient1.id,
            bookingMode: 'NORMAL',
            emergencyType: 'PREGNANCY',
            priority: 'HIGH',
            recommendedAmbulanceType: 'BLS',
            pickupLatitude: 22.7032,
            pickupLongitude: 75.8622,
            pickupAddress: 'Rajwada Circle, Indore',
            driver: driver2,
            amb: amb2,
            hosp: seededHospitals[0],
            distanceKm: 2.9,
            etaSeconds: 480,
            fareAmount: 514,
          },
          {
            requesterId: userByKey.patient2.id,
            bookingMode: 'SOS',
            emergencyType: 'GENERAL',
            priority: 'CRITICAL',
            recommendedAmbulanceType: 'ALS',
            pickupLatitude: 22.6951,
            pickupLongitude: 75.8548,
            pickupAddress: 'Bhanwarkuan Square, Indore',
            driver: driver1,
            amb: amb1,
            hosp: seededHospitals[4],
            distanceKm: 1.9,
            etaSeconds: 300,
            fareAmount: 917,
          },
        ];

        for (const s of samples) {
          const req = await store.createEmergencyRequest({
            requesterId: s.requesterId,
            bookingMode: s.bookingMode,
            emergencyType: s.emergencyType,
            priority: s.priority,
            recommendedAmbulanceType: s.recommendedAmbulanceType,
            requiredEquipment: ['stretcher'],
            preferredHospitalType: 'ANY',
            pickupLatitude: s.pickupLatitude,
            pickupLongitude: s.pickupLongitude,
            pickupAddress: s.pickupAddress,
            description: 'Seeded historical demo case',
            consentMedicalShare: true,
            status: 'COMPLETED',
            fareEstimate: s.fareAmount,
            assignedAmbulanceId: s.amb.id,
            assignedDriverId: s.driver.id,
            recommendedHospitalIds: [s.hosp.id],
          });
          await store.createTrip({
            requestId: req.id,
            driverId: s.driver.id,
            ambulanceId: s.amb.id,
            hospitalId: s.hosp.id,
            hospitalAckStatus: 'ACCEPTED',
            status: 'COMPLETED',
            distanceKm: s.distanceKm,
            etaSeconds: s.etaSeconds,
            fareAmount: s.fareAmount,
            driverReadyConfirmed: true,
            completedAt: new Date().toISOString(),
          });
        }
      }
    },

    async createUser({ role, name, phone, email, passwordHash, status = 'ACTIVE' }) {
      const normalizedEmail = email ? email.trim().toLowerCase() : null;
      const normalizedPhone = phone ? phone.trim() : null;
      if (normalizedEmail && state.users.some((u) => u.email === normalizedEmail)) {
        const err = new Error('Email already registered');
        err.statusCode = 409;
        throw err;
      }
      if (normalizedPhone && state.users.some((u) => u.phone === normalizedPhone)) {
        const err = new Error('Phone number already registered');
        err.statusCode = 409;
        throw err;
      }

      const now = new Date().toISOString();
      const user = {
        id: nextId('users'),
        role,
        name: name.trim(),
        phone: normalizedPhone,
        email: normalizedEmail,
        passwordHash,
        status,
        consentAt: now,
        createdAt: now,
        updatedAt: now,
      };
      state.users.push(user);
      return { ...user };
    },

    async findUserByEmailOrPhone(identifier, role = null) {
      const norm = String(identifier || '').trim().toLowerCase();
      const user = state.users.find(
        (u) =>
          (u.email === norm || u.phone === String(identifier || '').trim()) &&
          (!role || u.role === role)
      );
      return user ? { ...user } : null;
    },

    async findUserById(id) {
      const user = state.users.find((u) => u.id === Number(id));
      return user ? { ...user } : null;
    },

    async updateUserProfile(id, { name, phone, email }) {
      const user = state.users.find((u) => u.id === Number(id));
      if (!user) return null;
      if (name) user.name = name.trim();
      if (phone !== undefined) user.phone = phone ? phone.trim() : null;
      if (email !== undefined) user.email = email ? email.trim().toLowerCase() : null;
      user.updatedAt = new Date().toISOString();
      return { ...user };
    },

    async updateUserStatus(id, status) {
      const user = state.users.find((u) => u.id === Number(id));
      if (!user) return null;
      user.status = status;
      user.updatedAt = new Date().toISOString();
      return { ...user };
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
      if (state.drivers.some((d) => d.licenseNumber === cleanLicense)) {
        const err = new Error('Driving license number already registered');
        err.statusCode = 409;
        throw err;
      }
      if (state.ambulances.some((a) => a.registrationNumber === ambulance.registrationNumber.toUpperCase())) {
        const err = new Error('Ambulance registration number already registered');
        err.statusCode = 409;
        throw err;
      }

      const now = new Date().toISOString();
      const driver = {
        id: nextId('drivers'),
        userId: Number(userId),
        licenseNumber: cleanLicense,
        licenseMasked: licenseMasked || maskLicenseNumber(cleanLicense),
        licenseDocRef,
        rcDocRef,
        verificationStatus,
        verificationRemarks: null,
        isOnline: Boolean(isOnline),
        ratingAvg,
        tripsCount: 0,
        warningsCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      state.drivers.push(driver);

      const amb = {
        id: nextId('ambulances'),
        driverId: driver.id,
        registrationNumber: ambulance.registrationNumber.trim().toUpperCase(),
        ambulanceType: ambulance.ambulanceType || 'BLS',
        providerName: ambulance.providerName || 'Independent Operator',
        equipment: Array.isArray(ambulance.equipment) ? ambulance.equipment : ['stretcher', 'first_aid'],
        availability: ambulance.availability || 'OFFLINE',
        latitude: ambulance.latitude ?? null,
        longitude: ambulance.longitude ?? null,
        locationUpdatedAt: ambulance.latitude != null ? now : null,
        isSimulatedGps: Boolean(ambulance.isSimulatedGps),
        verifiedAt: ambulance.verifiedAt || null,
        activeTripId: null,
        createdAt: now,
        updatedAt: now,
      };
      state.ambulances.push(amb);
      return { driver: { ...driver }, ambulance: { ...amb } };
    },

    async findDriverByLicense(licenseNumber) {
      const clean = normalizeLicenseNumber(licenseNumber);
      const driver = state.drivers.find((d) => d.licenseNumber === clean);
      if (!driver) return null;
      const user = state.users.find((u) => u.id === driver.userId);
      return { driver: { ...driver }, user: user ? { ...user } : null };
    },

    async findDriverByUserId(userId) {
      const driver = state.drivers.find((d) => d.userId === Number(userId));
      return driver ? { ...driver } : null;
    },

    async findDriverById(id) {
      const driver = state.drivers.find((d) => d.id === Number(id));
      return driver ? { ...driver } : null;
    },

    async listDrivers(filter = {}) {
      return state.drivers
        .filter((d) => !filter.verificationStatus || d.verificationStatus === filter.verificationStatus)
        .map((d) => {
          const user = state.users.find((u) => u.id === d.userId);
          const amb = state.ambulances.find((a) => a.driverId === d.id);
          return {
            ...d,
            name: user?.name,
            phone: user?.phone,
            email: user?.email,
            userStatus: user?.status,
            ambulance: amb ? { ...amb } : null,
          };
        });
    },

    async verifyDriver(driverId, { verificationStatus, remarks = null }) {
      const driver = state.drivers.find((d) => d.id === Number(driverId));
      if (!driver) return null;
      const now = new Date().toISOString();
      driver.verificationStatus = verificationStatus;
      driver.verificationRemarks = remarks;
      driver.updatedAt = now;

      const user = state.users.find((u) => u.id === driver.userId);
      if (user) {
        user.status = verificationStatus === 'VERIFIED' ? 'ACTIVE' : verificationStatus === 'REJECTED' ? 'REJECTED' : 'PENDING_VERIFICATION';
        user.updatedAt = now;
      }

      const amb = state.ambulances.find((a) => a.driverId === driver.id);
      if (amb) {
        amb.verifiedAt = verificationStatus === 'VERIFIED' ? now : null;
        if (verificationStatus !== 'VERIFIED') {
          amb.availability = 'OFFLINE';
          driver.isOnline = false;
        }
        amb.updatedAt = now;
      }
      return { ...driver };
    },

    async setDriverOnline(driverId, isOnline) {
      const driver = state.drivers.find((d) => d.id === Number(driverId));
      if (!driver) return null;
      driver.isOnline = Boolean(isOnline);
      driver.updatedAt = new Date().toISOString();
      const amb = state.ambulances.find((a) => a.driverId === driver.id);
      if (amb && !amb.activeTripId) {
        amb.availability = isOnline ? 'AVAILABLE' : 'OFFLINE';
        amb.updatedAt = driver.updatedAt;
      }
      return { driver: { ...driver }, ambulance: amb ? { ...amb } : null };
    },

    async listCandidateAmbulances() {
      return state.ambulances.map((a) => {
        const driver = state.drivers.find((d) => d.id === a.driverId);
        const user = driver ? state.users.find((u) => u.id === driver.userId) : null;
        return {
          ...a,
          driverUserId: user?.id,
          driverName: user?.name,
          driverPhone: user?.phone,
          userStatus: user?.status,
          driverVerificationStatus: driver?.verificationStatus,
          driverIsOnline: driver?.isOnline,
          driverRatingAvg: driver?.ratingAvg,
        };
      });
    },

    async listAllAmbulances() {
      return store.listCandidateAmbulances();
    },

    async findAmbulanceByDriverId(driverId) {
      const amb = state.ambulances.find((a) => a.driverId === Number(driverId));
      return amb ? { ...amb } : null;
    },

    async findAmbulanceById(id) {
      const amb = state.ambulances.find((a) => a.id === Number(id));
      return amb ? { ...amb } : null;
    },

    async updateAmbulanceLocation(ambulanceId, { latitude, longitude, isSimulatedGps = false }) {
      const amb = state.ambulances.find((a) => a.id === Number(ambulanceId));
      if (!amb) return null;
      const now = new Date().toISOString();
      amb.latitude = latitude;
      amb.longitude = longitude;
      amb.locationUpdatedAt = now;
      amb.isSimulatedGps = Boolean(isSimulatedGps);
      amb.updatedAt = now;
      return { ...amb };
    },

    async atomicAssignAmbulance(ambulanceId, tripId) {
      const amb = state.ambulances.find((a) => a.id === Number(ambulanceId));
      if (!amb || amb.availability !== 'AVAILABLE' || amb.activeTripId !== null) {
        return { assigned: false, ambulance: null };
      }
      amb.availability = 'BUSY';
      amb.activeTripId = Number(tripId);
      amb.updatedAt = new Date().toISOString();
      return { assigned: true, ambulance: { ...amb } };
    },

    async releaseAmbulance(ambulanceId) {
      const amb = state.ambulances.find((a) => a.id === Number(ambulanceId));
      if (!amb) return null;
      const driver = state.drivers.find((d) => d.id === amb.driverId);
      amb.activeTripId = null;
      amb.availability = driver?.isOnline ? 'AVAILABLE' : 'OFFLINE';
      amb.updatedAt = new Date().toISOString();
      return { ...amb };
    },

    async setAmbulanceAvailability(ambulanceId, availability) {
      const amb = state.ambulances.find((a) => a.id === Number(ambulanceId));
      if (!amb) return null;
      amb.availability = availability;
      amb.updatedAt = new Date().toISOString();
      return { ...amb };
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
      if (state.hospitals.some((h) => h.registrationNumber === registrationNumber.trim().toUpperCase())) {
        const err = new Error('Hospital registration number already exists');
        err.statusCode = 409;
        throw err;
      }
      const now = new Date().toISOString();
      const hospital = {
        id: nextId('hospitals'),
        representativeUserId: Number(representativeUserId),
        name: name.trim(),
        registrationNumber: registrationNumber.trim().toUpperCase(),
        hospitalType,
        address: address.trim(),
        city: 'Indore',
        latitude: Number(latitude),
        longitude: Number(longitude),
        phone: phone.trim(),
        departments,
        workingHours: '24x7 Emergency',
        verificationStatus,
        emergencyStatus,
        ratingAvg,
        dataSource,
        createdAt: now,
        updatedAt: now,
      };
      state.hospitals.push(hospital);

      const snapshot = await store.updateHospitalFacility(hospital.id, representativeUserId, {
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

      return { ...hospital, latestFacility: snapshot };
    },

    async findHospitalByUserId(userId) {
      const hosp = state.hospitals.find((h) => h.representativeUserId === Number(userId));
      if (!hosp) return null;
      const latestFacility = state.hospitalFacilities
        .filter((f) => f.hospitalId === hosp.id)
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
      return { ...hosp, latestFacility };
    },

    async findHospitalById(id) {
      const hosp = state.hospitals.find((h) => h.id === Number(id));
      if (!hosp) return null;
      const latestFacility = state.hospitalFacilities
        .filter((f) => f.hospitalId === hosp.id)
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
      return { ...hosp, latestFacility };
    },

    async listHospitals(filter = {}) {
      return state.hospitals
        .filter((h) => !filter.verificationStatus || h.verificationStatus === filter.verificationStatus)
        .map((h) => {
          const latestFacility = state.hospitalFacilities
            .filter((f) => f.hospitalId === h.id)
            .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
          return { ...h, latestFacility };
        });
    },

    async verifyHospital(hospitalId, { verificationStatus }) {
      const hosp = state.hospitals.find((h) => h.id === Number(hospitalId));
      if (!hosp) return null;
      const now = new Date().toISOString();
      hosp.verificationStatus = verificationStatus;
      hosp.updatedAt = now;
      const user = state.users.find((u) => u.id === hosp.representativeUserId);
      if (user) {
        user.status = verificationStatus === 'VERIFIED' ? 'ACTIVE' : verificationStatus === 'REJECTED' ? 'REJECTED' : 'PENDING_VERIFICATION';
        user.updatedAt = now;
      }
      return { ...hosp };
    },

    async updateHospitalFacility(hospitalId, updatedBy, payload) {
      const hosp = state.hospitals.find((h) => h.id === Number(hospitalId));
      if (!hosp) return null;
      const now = new Date().toISOString();
      if (payload.emergencyStatus) {
        hosp.emergencyStatus = payload.emergencyStatus;
        hosp.updatedAt = now;
      }
      const snapshot = {
        id: nextId('hospitalFacilities'),
        hospitalId: hosp.id,
        emergencyBeds: Number(payload.emergencyBeds ?? 0),
        icuBeds: Number(payload.icuBeds ?? 0),
        ventilators: Number(payload.ventilators ?? 0),
        traumaCare: Boolean(payload.traumaCare),
        cardiacCare: Boolean(payload.cardiacCare),
        maternityCare: Boolean(payload.maternityCare),
        nicu: Boolean(payload.nicu),
        emergencyStatus: payload.emergencyStatus || hosp.emergencyStatus,
        updatedBy: Number(updatedBy),
        notes: payload.notes || null,
        isDemoData: Boolean(payload.isDemoData),
        updatedAt: now,
      };
      state.hospitalFacilities.push(snapshot);
      return { ...snapshot };
    },

    async getMedicalHistory(userId) {
      const mh = state.medicalHistory.find((m) => m.userId === Number(userId));
      return mh ? { ...mh } : null;
    },

    async upsertMedicalHistory(userId, payload) {
      const now = new Date().toISOString();
      let mh = state.medicalHistory.find((m) => m.userId === Number(userId));
      if (!mh) {
        mh = {
          id: nextId('medicalHistory'),
          userId: Number(userId),
          bloodGroup: payload.bloodGroup || null,
          allergies: payload.allergies || [],
          chronicConditions: payload.chronicConditions || [],
          medications: payload.medications || [],
          pastSurgeries: payload.pastSurgeries || [],
          emergencyContactName: payload.emergencyContactName || null,
          emergencyContactPhone: payload.emergencyContactPhone || null,
          updatedAt: now,
        };
        state.medicalHistory.push(mh);
      } else {
        Object.assign(mh, {
          bloodGroup: payload.bloodGroup ?? mh.bloodGroup,
          allergies: payload.allergies ?? mh.allergies,
          chronicConditions: payload.chronicConditions ?? mh.chronicConditions,
          medications: payload.medications ?? mh.medications,
          pastSurgeries: payload.pastSurgeries ?? mh.pastSurgeries,
          emergencyContactName: payload.emergencyContactName ?? mh.emergencyContactName,
          emergencyContactPhone: payload.emergencyContactPhone ?? mh.emergencyContactPhone,
          updatedAt: now,
        });
      }
      return { ...mh };
    },

    async createEmergencyRequest(payload) {
      const now = new Date().toISOString();
      const req = {
        id: nextId('emergencyRequests'),
        requesterId: Number(payload.requesterId),
        bookingMode: payload.bookingMode || 'NORMAL',
        emergencyType: payload.emergencyType || 'GENERAL',
        priority: payload.priority || 'NORMAL',
        recommendedAmbulanceType: payload.recommendedAmbulanceType || 'BLS',
        requiredEquipment: payload.requiredEquipment || ['stretcher'],
        preferredHospitalType: payload.preferredHospitalType || 'ANY',
        pickupLatitude: Number(payload.pickupLatitude),
        pickupLongitude: Number(payload.pickupLongitude),
        pickupAddress: payload.pickupAddress || 'Indore GPS Location',
        description: payload.description || null,
        consentMedicalShare: Boolean(payload.consentMedicalShare),
        status: payload.status || 'REQUESTED',
        fareEstimate: payload.fareEstimate ?? null,
        assignedAmbulanceId: payload.assignedAmbulanceId ?? null,
        assignedDriverId: payload.assignedDriverId ?? null,
        recommendedHospitalIds: payload.recommendedHospitalIds || [],
        rejectedDriverIds: payload.rejectedDriverIds || [],
        suspiciousFlag: Boolean(payload.suspiciousFlag),
        createdAt: now,
        updatedAt: now,
      };
      state.emergencyRequests.push(req);
      return { ...req };
    },

    async findEmergencyRequestById(id) {
      const req = state.emergencyRequests.find((r) => r.id === Number(id));
      return req ? { ...req } : null;
    },

    async listEmergencyRequests(filter = {}) {
      return state.emergencyRequests
        .filter((r) => {
          if (filter.requesterId && r.requesterId !== Number(filter.requesterId)) return false;
          if (filter.assignedDriverId && r.assignedDriverId !== Number(filter.assignedDriverId)) return false;
          if (filter.status && r.status !== filter.status) return false;
          return true;
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((r) => ({ ...r }));
    },

    async updateEmergencyRequest(id, patch) {
      const req = state.emergencyRequests.find((r) => r.id === Number(id));
      if (!req) return null;
      Object.assign(req, patch, { updatedAt: new Date().toISOString() });
      return { ...req };
    },

    async createTrip(payload) {
      const now = new Date().toISOString();
      const trip = {
        id: nextId('trips'),
        requestId: Number(payload.requestId),
        driverId: Number(payload.driverId),
        ambulanceId: Number(payload.ambulanceId),
        hospitalId: payload.hospitalId ? Number(payload.hospitalId) : null,
        hospitalAckStatus: payload.hospitalAckStatus || 'NONE',
        status: payload.status || 'ACCEPTED',
        distanceKm: payload.distanceKm ?? null,
        etaSeconds: payload.etaSeconds ?? null,
        fareAmount: payload.fareAmount ?? null,
        lateCancelFee: Number(payload.lateCancelFee || 0),
        driverReadyConfirmed: Boolean(payload.driverReadyConfirmed),
        cancellationReason: payload.cancellationReason || null,
        startedAt: now,
        patientOnboardAt: payload.patientOnboardAt || null,
        arrivedAt: payload.arrivedAt || null,
        completedAt: payload.completedAt || null,
        updatedAt: now,
      };
      state.trips.push(trip);
      return { ...trip };
    },

    async findTripById(id) {
      const trip = state.trips.find((t) => t.id === Number(id));
      return trip ? { ...trip } : null;
    },

    async findTripByRequestId(requestId) {
      const trip = state.trips.find((t) => t.requestId === Number(requestId));
      return trip ? { ...trip } : null;
    },

    async listTrips(filter = {}) {
      return state.trips
        .filter((t) => {
          if (filter.driverId && t.driverId !== Number(filter.driverId)) return false;
          if (filter.hospitalId && t.hospitalId !== Number(filter.hospitalId)) return false;
          if (filter.status && t.status !== filter.status) return false;
          return true;
        })
        .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
        .map((t) => ({ ...t }));
    },

    async updateTrip(id, patch) {
      const trip = state.trips.find((t) => t.id === Number(id));
      if (!trip) return null;
      Object.assign(trip, patch, { updatedAt: new Date().toISOString() });
      return { ...trip };
    },

    async addTripStatusLog({ tripId, status, actorUserId, latitude = null, longitude = null, note = null }) {
      const log = {
        id: nextId('tripStatusLogs'),
        tripId: Number(tripId),
        status,
        actorUserId: Number(actorUserId),
        latitude,
        longitude,
        note,
        createdAt: new Date().toISOString(),
      };
      state.tripStatusLogs.push(log);
      return { ...log };
    },

    async listTripStatusLogs(tripId) {
      return state.tripStatusLogs
        .filter((l) => l.tripId === Number(tripId))
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .map((l) => ({ ...l }));
    },

    async createShareLink({ requestId, tokenHash, expiresAt }) {
      const link = {
        id: nextId('shareLinks'),
        requestId: Number(requestId),
        tokenHash,
        expiresAt,
        revokedAt: null,
        createdAt: new Date().toISOString(),
      };
      state.shareLinks.push(link);
      return { ...link };
    },

    async findShareLinkByTokenHash(tokenHash) {
      const link = state.shareLinks.find((l) => l.tokenHash === tokenHash && !l.revokedAt);
      return link ? { ...link } : null;
    },

    async createNotification({ recipientUserId = null, roleRoom = null, type, title, body, payload = null }) {
      const notif = {
        id: nextId('notifications'),
        recipientUserId: recipientUserId ? Number(recipientUserId) : null,
        roleRoom,
        type,
        title,
        body,
        payload,
        readAt: null,
        createdAt: new Date().toISOString(),
      };
      state.notifications.push(notif);
      return { ...notif };
    },

    async listNotificationsForUser(userId, roleRoom = null) {
      return state.notifications
        .filter((n) => n.recipientUserId === Number(userId) || (roleRoom && n.roleRoom === roleRoom))
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 50)
        .map((n) => ({ ...n }));
    },

    async markNotificationRead(id, userId) {
      const n = state.notifications.find((item) => item.id === Number(id) && item.recipientUserId === Number(userId));
      if (!n) return null;
      n.readAt = new Date().toISOString();
      return { ...n };
    },

    async createComplaint(payload) {
      const comp = {
        id: nextId('complaints'),
        submittedBy: Number(payload.submittedBy),
        targetType: payload.targetType || 'SYSTEM',
        targetId: payload.targetId ? Number(payload.targetId) : null,
        tripId: payload.tripId ? Number(payload.tripId) : null,
        category: payload.category,
        description: payload.description,
        status: 'OPEN',
        assignedAdminId: null,
        resolution: null,
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      };
      state.complaints.push(comp);
      return { ...comp };
    },

    async listComplaints(filter = {}) {
      return state.complaints
        .filter((c) => (!filter.submittedBy || c.submittedBy === Number(filter.submittedBy)) && (!filter.status || c.status === filter.status))
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((c) => ({ ...c }));
    },

    async resolveComplaint(id, { status = 'RESOLVED', assignedAdminId, resolution }) {
      const comp = state.complaints.find((c) => c.id === Number(id));
      if (!comp) return null;
      comp.status = status;
      comp.assignedAdminId = Number(assignedAdminId);
      comp.resolution = resolution;
      comp.resolvedAt = new Date().toISOString();
      return { ...comp };
    },

    async createRating(payload) {
      const exists = state.ratings.find(
        (r) => r.tripId === Number(payload.tripId) && r.fromUserId === Number(payload.fromUserId) && r.toEntityType === payload.toEntityType
      );
      if (exists) {
        const err = new Error('You have already rated this entity for this trip');
        err.statusCode = 409;
        throw err;
      }
      const rating = {
        id: nextId('ratings'),
        tripId: Number(payload.tripId),
        fromUserId: Number(payload.fromUserId),
        toEntityType: payload.toEntityType,
        toEntityId: Number(payload.toEntityId),
        score: Number(payload.score),
        review: payload.review || null,
        createdAt: new Date().toISOString(),
      };
      state.ratings.push(rating);
      return { ...rating };
    },

    async addAuditLog({ actorUserId = null, actorRole = null, action, resourceType, resourceId = null, details = null }) {
      const log = {
        id: nextId('auditLogs'),
        actorUserId: actorUserId ? Number(actorUserId) : null,
        actorRole,
        action,
        resourceType,
        resourceId: resourceId != null ? String(resourceId) : null,
        details,
        createdAt: new Date().toISOString(),
      };
      state.auditLogs.push(log);
      return { ...log };
    },

    async listAuditLogs(limit = 50) {
      return state.auditLogs
        .slice()
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit)
        .map((l) => ({ ...l }));
    },

    async listUsers() {
      return state.users.map(({ passwordHash, ...rest }) => ({ ...rest }));
    },

    async getAdminAnalytics() {
      const categoryCounts = {};
      for (const r of state.emergencyRequests) {
        categoryCounts[r.emergencyType] = (categoryCounts[r.emergencyType] || 0) + 1;
      }
      const completedTrips = state.trips.filter((t) => t.status === 'COMPLETED');
      const avgEtaMinutes = completedTrips.length
        ? Number((completedTrips.reduce((sum, t) => sum + (Number(t.etaSeconds || 420) / 60), 0) / completedTrips.length).toFixed(1))
        : 0;

      return {
        totals: {
          users: state.users.filter((u) => u.role === 'USER').length,
          drivers: state.drivers.length,
          verifiedDrivers: state.drivers.filter((d) => d.verificationStatus === 'VERIFIED').length,
          ambulances: state.ambulances.length,
          availableAmbulances: state.ambulances.filter((a) => a.availability === 'AVAILABLE').length,
          busyAmbulances: state.ambulances.filter((a) => a.availability === 'BUSY').length,
          hospitals: state.hospitals.length,
          verifiedHospitals: state.hospitals.filter((h) => h.verificationStatus === 'VERIFIED').length,
          activeRequests: state.emergencyRequests.filter((r) => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status)).length,
          completedTrips: completedTrips.length,
          cancelledRequests: state.emergencyRequests.filter((r) => r.status === 'CANCELLED').length,
          avgEtaMinutes,
        },
        byCategory: categoryCounts,
        ambulanceUtilization: {
          AVAILABLE: state.ambulances.filter((a) => a.availability === 'AVAILABLE').length,
          BUSY: state.ambulances.filter((a) => a.availability === 'BUSY').length,
          OFFLINE: state.ambulances.filter((a) => a.availability === 'OFFLINE').length,
        },
      };
    },
  };

  return store;
}
