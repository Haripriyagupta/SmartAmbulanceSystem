import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { createDataStore } from '../src/db/index.js';
import { createApp } from '../src/app.js';

let app;

/**
 * Invoke the Express app in-process without opening a TCP socket,
 * ensuring full HTTP middleware/routing/auth integration tests run reliably in sandboxed environments.
 */
async function api(path, { method = 'GET', token = null, body = null } = {}) {
  const socket = new PassThrough();
  const req = new http.IncomingMessage(socket);
  req.method = method;
  req.url = path;
  req.headers = {
    host: 'localhost',
    'content-type': 'application/json',
  };
  if (token) req.headers.authorization = `Bearer ${token}`;

  const rawBody = body ? JSON.stringify(body) : null;
  if (rawBody) {
    req.headers['content-length'] = String(Buffer.byteLength(rawBody));
  }

  return new Promise((resolve, reject) => {
    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      const text = Buffer.concat(chunks).toString('utf8');
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { raw: text };
      }
      resolve({ status: res.statusCode, data });
      return origEnd(chunk, encoding, cb);
    };
    res.on('error', reject);

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });

    if (rawBody) req.push(rawBody);
    req.push(null);
  });
}

test.before(async () => {
  const store = await createDataStore('memory');
  ({ app } = createApp(store, { disableRateLimit: true }));
});

test('Health endpoint reports memory store active', async () => {
  const res = await api('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.equal(res.data.dbMode, 'memory');
});

test('Driver logs in via Driving License Number + Password; pending driver blocked until Admin verifies', async () => {
  const pendingLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { role: 'DRIVER', licenseNumber: 'MP0920230099112', password: 'Demo@1234' },
  });
  assert.equal(pendingLogin.status, 200);
  assert.equal(pendingLogin.data.driver.verificationStatus, 'PENDING');

  const goOnlineBlocked = await api('/api/driver/availability', {
    method: 'POST',
    token: pendingLogin.data.token,
    body: { isOnline: true },
  });
  assert.equal(goOnlineBlocked.status, 403);

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { role: 'ADMIN', identifier: 'admin@rapidaid.demo', password: 'Demo@1234' },
  });
  assert.equal(adminLogin.status, 200);

  const verifyRes = await api(`/api/admin/drivers/${pendingLogin.data.driver.id}/verify`, {
    method: 'POST',
    token: adminLogin.data.token,
    body: { verificationStatus: 'VERIFIED', remarks: 'License checked' },
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.driver.verificationStatus, 'VERIFIED');
});

test('End-to-end Emergency SOS -> Allocation -> Accept -> Patient Onboard -> Hospital Notification -> Consent Medical History -> Complete & Ready', async () => {
  const patientLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { role: 'USER', identifier: 'patient@rapidaid.demo', password: 'Demo@1234' },
  });
  assert.equal(patientLogin.status, 200);
  const patientToken = patientLogin.data.token;

  const sosRes = await api('/api/user/requests', {
    method: 'POST',
    token: patientToken,
    body: {
      bookingMode: 'SOS',
      emergencyType: 'CARDIAC',
      pickupLatitude: 22.7248,
      pickupLongitude: 75.8842,
      pickupAddress: 'Palasia Square, Indore',
      consentMedicalShare: true,
    },
  });
  assert.equal(sosRes.status, 201);
  assert.equal(sosRes.data.request.status, 'OFFERED');
  assert.ok(sosRes.data.offeredCandidate);
  assert.equal(sosRes.data.offeredCandidate.ambulanceType, 'ALS');
  const reqId = sosRes.data.request.id;

  const shareRes = await api(`/api/user/requests/${reqId}/share`, {
    method: 'POST',
    token: patientToken,
  });
  assert.equal(shareRes.status, 201);
  const publicTrack = await api(`/api/user/track/${shareRes.data.shareToken}`);
  assert.equal(publicTrack.status, 200);
  assert.equal(publicTrack.data.request.id, reqId);

  const driverLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { role: 'DRIVER', licenseNumber: 'MP0920200011223', password: 'Demo@1234' },
  });
  assert.equal(driverLogin.status, 200);
  const driverToken = driverLogin.data.token;

  const acceptRes = await api(`/api/driver/offers/${reqId}/accept`, {
    method: 'POST',
    token: driverToken,
  });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.data.ambulance.availability, 'BUSY');
  const tripId = acceptRes.data.trip.id;

  const gpsRes = await api('/api/driver/location', {
    method: 'POST',
    token: driverToken,
    body: { latitude: 22.7246, longitude: 75.884 },
  });
  assert.equal(gpsRes.status, 200);

  for (const nextStatus of ['DRIVER_EN_ROUTE', 'DRIVER_ARRIVED', 'PATIENT_ONBOARD']) {
    const stRes = await api(`/api/driver/trips/${tripId}/status`, {
      method: 'POST',
      token: driverToken,
      body: { nextStatus },
    });
    assert.equal(stRes.status, 200);
  }

  const cancelBlocked = await api(`/api/user/requests/${reqId}/cancel`, {
    method: 'POST',
    token: patientToken,
  });
  assert.equal(cancelBlocked.status, 400);

  const dashRes = await api('/api/driver/dashboard', { token: driverToken });
  assert.ok(dashRes.data.activeHospital);
  const hospId = dashRes.data.activeHospital.id;

  const emailByHosp = {
    1: 'myhospital@rapidaid.demo',
    2: 'carechl@rapidaid.demo',
    3: 'bombay@rapidaid.demo',
    4: 'apollo@rapidaid.demo',
    5: 'choithram@rapidaid.demo',
    6: 'medanta@rapidaid.demo',
  };
  const hospLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { role: 'HOSPITAL', identifier: emailByHosp[hospId], password: 'Demo@1234' },
  });
  assert.equal(hospLogin.status, 200);
  const hospToken = hospLogin.data.token;

  const medRes = await api(`/api/hospital/trips/${tripId}/medical-summary`, {
    token: hospToken,
  });
  assert.equal(medRes.status, 200);
  assert.equal(medRes.data.medicalHistory.bloodGroup, 'O+');

  const ackRes = await api(`/api/hospital/trips/${tripId}/acknowledge`, {
    method: 'POST',
    token: hospToken,
    body: { decision: 'ACCEPTED', note: 'Cardiac bay ready' },
  });
  assert.equal(ackRes.status, 200);
  assert.equal(ackRes.data.trip.hospitalAckStatus, 'ACCEPTED');

  const arrivedRes = await api(`/api/driver/trips/${tripId}/status`, {
    method: 'POST',
    token: driverToken,
    body: { nextStatus: 'ARRIVED_AT_HOSPITAL' },
  });
  assert.equal(arrivedRes.status, 200);

  const completedRes = await api(`/api/driver/trips/${tripId}/status`, {
    method: 'POST',
    token: driverToken,
    body: { nextStatus: 'COMPLETED' },
  });
  assert.equal(completedRes.status, 200);

  const readyRes = await api(`/api/driver/trips/${tripId}/confirm-ready`, {
    method: 'POST',
    token: driverToken,
  });
  assert.equal(readyRes.status, 200);
  assert.equal(readyRes.data.ambulance.availability, 'AVAILABLE');
});
