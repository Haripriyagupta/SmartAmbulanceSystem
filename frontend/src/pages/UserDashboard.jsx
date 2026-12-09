import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';
import LiveMap from '../components/LiveMap.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';

export default function UserDashboard({ socket }) {
  const [pickup, setPickup] = useState({
    latitude: 22.7248,
    longitude: 75.8842,
    address: 'Palasia Square, Indore',
  });
  const [emergencyType, setEmergencyType] = useState('CARDIAC');
  const [preferredAmbulanceType, setPreferredAmbulanceType] = useState('');
  const [preferredHospitalType, setPreferredHospitalType] = useState('ANY');
  const [description, setDescription] = useState('');
  const [consentMedicalShare, setConsentMedicalShare] = useState(true);

  const [preview, setPreview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [liveAmbulanceLoc, setLiveAmbulanceLoc] = useState(null);
  const [shareUrl, setShareUrl] = useState('');
  const [medHistory, setMedHistory] = useState({
    bloodGroup: 'O+',
    allergies: '',
    chronicConditions: '',
    medications: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [showMedForm, setShowMedForm] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadData() {
    try {
      const [reqRes, hospRes, medRes] = await Promise.all([
        apiRequest('/api/user/requests'),
        apiRequest('/api/hospitals/public'),
        apiRequest('/api/user/medical-history'),
      ]);
      setRequests(reqRes.requests || []);
      setHospitals(hospRes.hospitals || []);
      if (medRes.medicalHistory) {
        setMedHistory({
          bloodGroup: medRes.medicalHistory.bloodGroup || '',
          allergies: (medRes.medicalHistory.allergies || []).join(', '),
          chronicConditions: (medRes.medicalHistory.chronicConditions || []).join(', '),
          medications: (medRes.medicalHistory.medications || []).join(', '),
          emergencyContactName: medRes.medicalHistory.emergencyContactName || '',
          emergencyContactPhone: medRes.medicalHistory.emergencyContactPhone || '',
        });
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => loadData();
    const onLoc = (loc) => setLiveAmbulanceLoc(loc);
    socket.on('request:updated', onRefresh);
    socket.on('trip:updated', onRefresh);
    socket.on('ambulance:location', onLoc);
    return () => {
      socket.off('request:updated', onRefresh);
      socket.off('trip:updated', onRefresh);
      socket.off('ambulance:location', onLoc);
    };
  }, [socket]);

  function detectBrowserGps() {
    if (!navigator.geolocation) {
      setError('Browser Geolocation is not supported. Click the map to set pickup manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPickup({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          address: 'Detected Device GPS Location',
        });
        setFeedback('Pickup coordinates updated from device GPS.');
      },
      () => {
        setError('GPS permission denied or unavailable. Click the Indore map to adjust pickup.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handlePreview() {
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/user/preview', {
        method: 'POST',
        body: {
          pickupLatitude: pickup.latitude,
          pickupLongitude: pickup.longitude,
          emergencyType,
          preferredAmbulanceType: preferredAmbulanceType || null,
          preferredHospitalType,
        },
      });
      setPreview(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitEmergency(mode) {
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/user/requests', {
        method: 'POST',
        body: {
          bookingMode: mode,
          emergencyType,
          preferredAmbulanceType: mode === 'SOS' ? null : preferredAmbulanceType || null,
          preferredHospitalType,
          pickupLatitude: pickup.latitude,
          pickupLongitude: pickup.longitude,
          pickupAddress: pickup.address,
          description,
          consentMedicalShare,
        },
      });
      setFeedback(
        data.offeredCandidate
          ? `${mode} submitted! Offered to ${data.offeredCandidate.ambulanceType} unit ${data.offeredCandidate.registrationNumber} (~${Math.ceil(data.offeredCandidate.etaSeconds / 60)} min away).`
          : `${mode} submitted, but no verified ambulance is currently free. Call 108/112 immediately.`
      );
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(reqId) {
    setError('');
    try {
      const res = await apiRequest(`/api/user/requests/${reqId}/cancel`, {
        method: 'POST',
        body: { reason: 'User requested cancellation' },
      });
      setFeedback(res.message);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleShare(reqId) {
    try {
      const res = await apiRequest(`/api/user/requests/${reqId}/share`, { method: 'POST' });
      const url = `${window.location.origin}${res.sharePath}`;
      setShareUrl(url);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveMedicalHistory(e) {
    e.preventDefault();
    try {
      const splitList = (v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      await apiRequest('/api/user/medical-history', {
        method: 'PUT',
        body: {
          bloodGroup: medHistory.bloodGroup,
          allergies: splitList(medHistory.allergies),
          chronicConditions: splitList(medHistory.chronicConditions),
          medications: splitList(medHistory.medications),
          emergencyContactName: medHistory.emergencyContactName,
          emergencyContactPhone: medHistory.emergencyContactPhone,
        },
      });
      setFeedback('Medical history saved (shared only when you enable consent on an emergency).');
      setShowMedForm(false);
    } catch (err) {
      setError(err.message);
    }
  }

  const activeReq =
    requests.find((r) => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status)) || requests[0] || null;

  const activeAmb = activeReq?.ambulance
    ? {
        ...activeReq.ambulance,
        ...(liveAmbulanceLoc && liveAmbulanceLoc.ambulanceId === activeReq.ambulance.id ? liveAmbulanceLoc : {}),
      }
    : null;

  const routes = [];
  if (activeReq?.routeToPickup?.geometry) {
    routes.push({ geometry: activeReq.routeToPickup.geometry, color: '#dc2626' });
  }
  if (activeReq?.routeToHospital?.geometry) {
    routes.push({ geometry: activeReq.routeToHospital.geometry, color: '#2563eb' });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {feedback}
        </div>
      )}

      {/* Top SOS + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="rounded-xl bg-red-50 p-4 border border-red-200">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-red-900">1-Tap Emergency SOS</h2>
                <p className="text-xs text-red-700">
                  Prioritizes fastest suitable BLS/ALS ambulance near your GPS.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitEmergency('SOS')}
                className="shrink-0 rounded-xl bg-red-600 px-5 py-3 text-sm font-extrabold text-white shadow-md hover:bg-red-700 active:scale-95 disabled:opacity-50"
              >
                SOS NOW
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Normal Ambulance Booking &amp; Preview</h3>
            <button
              type="button"
              onClick={detectBrowserGps}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Use My GPS
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency Type</label>
              <select
                value={emergencyType}
                onChange={(e) => setEmergencyType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ACCIDENT">Accident / Trauma</option>
                <option value="CARDIAC">Cardiac Emergency</option>
                <option value="PREGNANCY">Pregnancy / Maternity</option>
                <option value="GENERAL">General Medical</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Ambulance Class</label>
              <select
                value={preferredAmbulanceType}
                onChange={(e) => setPreferredAmbulanceType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Smart Auto-Recommend</option>
                <option value="BLS">BLS (Basic Life Support)</option>
                <option value="ALS">ALS (Advanced Life Support)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Hospital Preference</label>
              <select
                value={preferredHospitalType}
                onChange={(e) => setPreferredHospitalType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ANY">Any Verified Hospital</option>
                <option value="GOVT">Government Preferred</option>
                <option value="PRIVATE">Private Preferred</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Pickup Address</label>
              <input
                type="text"
                value={pickup.address}
                onChange={(e) => setPickup({ ...pickup, address: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Medical Notes (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Chest pain, conscious, 2nd floor"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={consentMedicalShare}
              onChange={(e) => setConsentMedicalShare(e.target.checked)}
              className="rounded border-slate-300 text-red-600"
            />
            Consent to share saved medical summary with receiving hospital during active trip
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handlePreview}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              Smart Preview (Fare &amp; Hospitals)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitEmergency('NORMAL')}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Confirm Normal Booking
            </button>
            <button
              type="button"
              onClick={() => setShowMedForm((s) => !s)}
              className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
            >
              {showMedForm ? 'Hide Medical Profile' : 'Edit Medical Profile'}
            </button>
          </div>

          {showMedForm && (
            <form onSubmit={saveMedicalHistory} className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <div className="text-xs font-bold text-blue-900">Private Medical Summary (Consent-Gated)</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  placeholder="Blood Group (e.g. O+)"
                  value={medHistory.bloodGroup}
                  onChange={(e) => setMedHistory({ ...medHistory, bloodGroup: e.target.value })}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                />
                <input
                  placeholder="Allergies (comma separated)"
                  value={medHistory.allergies}
                  onChange={(e) => setMedHistory({ ...medHistory, allergies: e.target.value })}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                />
                <input
                  placeholder="Chronic conditions"
                  value={medHistory.chronicConditions}
                  onChange={(e) => setMedHistory({ ...medHistory, chronicConditions: e.target.value })}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                />
                <input
                  placeholder="Medications"
                  value={medHistory.medications}
                  onChange={(e) => setMedHistory({ ...medHistory, medications: e.target.value })}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
              >
                Save Medical Summary
              </button>
            </form>
          )}
        </div>

        {/* Live Map */}
        <div className="space-y-4 lg:col-span-7">
          <LiveMap
            pickup={{ latitude: pickup.latitude, longitude: pickup.longitude, label: pickup.address }}
            ambulances={activeAmb ? [activeAmb] : []}
            hospitals={hospitals}
            routes={routes}
            onSelectPickup={(coords) => setPickup({ ...pickup, ...coords, address: 'Manual Map Pin (Indore)' })}
            heightClass="h-80 sm:h-[420px]"
          />

          {preview && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Smart Emergency Assistance Recommendation
                </h3>
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-800">
                  Recommended: {preview.recommendedAmbulanceType}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
                <span>BLS Est: ₹{preview.fareOptions.BLS.totalEstimate}</span>
                <span>ALS Est: ₹{preview.fareOptions.ALS.totalEstimate}</span>
                <span>Equipment: {preview.requiredEquipment.join(', ')}</span>
              </div>
              <div className="mt-3 space-y-2">
                {preview.recommendedHospitals.slice(0, 3).map((h) => (
                  <div
                    key={h.hospitalId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{h.name}</span>{' '}
                      <span className="text-slate-500">({h.hospitalType})</span>
                      <div className="text-[11px] text-slate-600">{h.reasons.join(' · ')}</div>
                    </div>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                      Score {h.score}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active / Recent Request Tracking */}
      {activeReq && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Request #{activeReq.id} · {activeReq.bookingMode} ({activeReq.emergencyType})
              </h3>
              <p className="text-xs text-slate-500">
                Pickup: {activeReq.pickupAddress} · Est. Fare: ₹{activeReq.fareEstimate || '--'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleShare(activeReq.id)}
                className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
              >
                Share Live Tracking Link
              </button>
              {!['PATIENT_ONBOARD', 'ARRIVED_AT_HOSPITAL', 'COMPLETED', 'CANCELLED', 'EXPIRED'].includes(
                activeReq.status
              ) && (
                <button
                  type="button"
                  onClick={() => handleCancel(activeReq.id)}
                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  Cancel Request
                </button>
              )}
            </div>
          </div>

          <StatusTimeline status={activeReq.status} />

          {shareUrl && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              Family tracking URL:{' '}
              <a href={shareUrl} className="font-mono underline" target="_blank" rel="noreferrer">
                {shareUrl}
              </a>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="font-bold text-slate-800">Assigned Ambulance &amp; Driver</div>
              {activeReq.driver ? (
                <div className="mt-1 space-y-1 text-slate-600">
                  <div>
                    Driver: <strong>{activeReq.driver.name}</strong> ({activeReq.driver.phone})
                  </div>
                  <div>
                    Vehicle: <strong>{activeReq.ambulance?.registrationNumber}</strong> (
                    {activeReq.ambulance?.ambulanceType})
                  </div>
                  {activeReq.routeToPickup && (
                    <div>
                      Pickup ETA: ~{Math.ceil(activeReq.routeToPickup.etaSeconds / 60)} min (
                      {activeReq.routeToPickup.distanceKm} km · {activeReq.routeToPickup.provider})
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-1 text-slate-500">Searching for eligible ambulance...</div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="font-bold text-slate-800">Destination Hospital</div>
              {activeReq.hospital ? (
                <div className="mt-1 space-y-1 text-slate-600">
                  <div>
                    <strong>{activeReq.hospital.name}</strong> ({activeReq.hospital.hospitalType})
                  </div>
                  <div>{activeReq.hospital.address}</div>
                  <div>Hospital Alert Status: {activeReq.trip?.hospitalAckStatus}</div>
                </div>
              ) : (
                <div className="mt-1 text-slate-500">
                  Recommended hospital is alerted once patient is onboard.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
