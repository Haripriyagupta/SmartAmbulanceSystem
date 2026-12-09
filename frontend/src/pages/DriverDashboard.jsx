import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client.js';
import LiveMap from '../components/LiveMap.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';

const NEXT_STAGE_MAP = {
  ACCEPTED: { next: 'DRIVER_EN_ROUTE', label: 'Start Moving to Pickup (On the Way)' },
  DRIVER_EN_ROUTE: { next: 'DRIVER_ARRIVED', label: 'Mark Reached Pickup Location' },
  DRIVER_ARRIVED: { next: 'PATIENT_ONBOARD', label: 'Patient Onboard (Notify Hospital)' },
  PATIENT_ONBOARD: { next: 'ARRIVED_AT_HOSPITAL', label: 'Reached Destination Hospital' },
  ARRIVED_AT_HOSPITAL: { next: 'COMPLETED', label: 'Complete Trip' },
};

export default function DriverDashboard({ socket }) {
  const [data, setData] = useState(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const watchIdRef = useRef(null);

  async function loadDashboard() {
    try {
      const res = await apiRequest('/api/driver/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadDashboard();
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => loadDashboard();
    socket.on('driver:offer', onRefresh);
    socket.on('driver:verified', onRefresh);
    socket.on('trip:updated', onRefresh);
    socket.on('trip:cancelled', onRefresh);
    return () => {
      socket.off('driver:offer', onRefresh);
      socket.off('driver:verified', onRefresh);
      socket.off('trip:updated', onRefresh);
      socket.off('trip:cancelled', onRefresh);
    };
  }, [socket]);

  async function toggleOnline() {
    setError('');
    try {
      const next = !data.driver.isOnline;
      await apiRequest('/api/driver/availability', {
        method: 'POST',
        body: { isOnline: next },
      });
      setMessage(next ? 'You are now ONLINE and ready for emergency offers.' : 'You are now OFFLINE.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendCoordinates(latitude, longitude, isSimulatedGps = false) {
    if (socket?.connected) {
      socket.emit('driver:location', { latitude, longitude, isSimulatedGps });
    }
    await apiRequest('/api/driver/location', {
      method: 'POST',
      body: { latitude, longitude, isSimulatedGps },
    });
    await loadDashboard();
  }

  function toggleWatchGps() {
    if (gpsActive) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      setGpsActive(false);
      return;
    }
    if (!navigator.geolocation) {
      setError('Device Geolocation API unavailable in this browser.');
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        sendCoordinates(
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6)),
          false
        ).catch(() => {});
      },
      () => setError('Unable to read live device GPS. Use Simulate Step for demo testing.'),
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
    setGpsActive(true);
  }

  async function simulateStep() {
    const amb = data?.ambulance;
    const req = data?.activeRequest;
    const hosp = data?.activeHospital;
    if (!amb) return;

    const target =
      data?.activeTrip?.status === 'PATIENT_ONBOARD' && hosp
        ? hosp
        : req
          ? { latitude: req.pickupLatitude, longitude: req.pickupLongitude }
          : { latitude: (amb.latitude || 22.724) + 0.002, longitude: (amb.longitude || 75.884) + 0.002 };

    const curLat = amb.latitude ?? 22.72;
    const curLng = amb.longitude ?? 75.88;
    const nextLat = Number((curLat + (target.latitude - curLat) * 0.35).toFixed(6));
    const nextLng = Number((curLng + (target.longitude - curLng) * 0.35).toFixed(6));

    await sendCoordinates(nextLat, nextLng, true);
    setMessage('Simulated GPS step broadcast to Patient, Hospital & Admin.');
  }

  async function respondOffer(action) {
    setError('');
    try {
      const reqId = data.pendingOffer.id;
      await apiRequest(`/api/driver/offers/${reqId}/${action}`, { method: 'POST' });
      setMessage(action === 'accept' ? 'Offer accepted! Navigate to pickup.' : 'Offer rejected and reassigned.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function advanceTrip(nextStatus) {
    setError('');
    try {
      await apiRequest(`/api/driver/trips/${data.activeTrip.id}/status`, {
        method: 'POST',
        body: { nextStatus },
      });
      setMessage(`Trip status updated to ${nextStatus}.`);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmReady(tripId) {
    setError('');
    try {
      const res = await apiRequest(`/api/driver/trips/${tripId}/confirm-ready`, { method: 'POST' });
      setMessage(res.message);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading Driver Panel...</div>;
  }

  const { driver, ambulance, pendingOffer, activeTrip, unconfirmedTrip, activeRequest, requester, activeHospital } =
    data;

  const routes = [];
  if (data.pickupRoute?.geometry) routes.push({ geometry: data.pickupRoute.geometry, color: '#dc2626' });
  if (data.hospitalRoute?.geometry) routes.push({ geometry: data.hospitalRoute.geometry, color: '#2563eb' });

  const nextStage = activeTrip ? NEXT_STAGE_MAP[activeTrip.status] : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      {driver.verificationStatus !== 'VERIFIED' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Account Status: <strong>{driver.verificationStatus}</strong>. An administrator must verify your
          Driving License ({driver.licenseMasked}) before you can go online or accept requests.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {message}
        </div>
      )}

      {/* Driver Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Ambulance {ambulance?.registrationNumber} ({ambulance?.ambulanceType})
          </h2>
          <p className="text-xs text-slate-500">
            License: {driver.licenseMasked} · Availability:{' '}
            <strong className="text-slate-800">{ambulance?.availability}</strong> · Equipment:{' '}
            {(ambulance?.equipment || []).join(', ')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={driver.verificationStatus !== 'VERIFIED' || Boolean(activeTrip)}
            onClick={toggleOnline}
            className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
              driver.isOnline ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-700 hover:bg-slate-800'
            }`}
          >
            {driver.isOnline ? 'Online (Tap to Go Offline)' : 'Offline (Tap to Go Online)'}
          </button>

          <button
            type="button"
            onClick={toggleWatchGps}
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              gpsActive
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {gpsActive ? 'Live GPS Active' : 'Start Live GPS (watchPosition)'}
          </button>

          <button
            type="button"
            onClick={simulateStep}
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
          >
            Simulate GPS Step
          </button>
        </div>
      </div>

      {/* Automated Ambulance Availability Confirmation */}
      {unconfirmedTrip && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-300 bg-blue-50 p-4">
          <div className="text-xs text-blue-900">
            <strong>Trip #{unconfirmedTrip.id} Completed!</strong> Confirm your vehicle is sanitized and
            ready so Automated Availability Management can restore status to AVAILABLE.
          </div>
          <button
            type="button"
            onClick={() => confirmReady(unconfirmedTrip.id)}
            className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            Confirm Vehicle Ready → Set AVAILABLE
          </button>
        </div>
      )}

      {/* Pending Offer */}
      {pendingOffer && (
        <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                {pendingOffer.bookingMode} OFFER · {pendingOffer.emergencyType}
              </span>
              <h3 className="mt-2 text-base font-bold text-slate-900">
                Pickup: {pendingOffer.pickupAddress}
              </h3>
              <p className="text-xs text-slate-600">
                Requester: {requester?.name} ({requester?.phone}) · Est. Fare: ₹{pendingOffer.fareEstimate}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => respondOffer('accept')}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Accept Request
              </button>
              <button
                type="button"
                onClick={() => respondOffer('reject')}
                className="rounded-xl border border-red-300 bg-white px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Trip + Navigation Map */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {activeTrip ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Active Trip #{activeTrip.id} · {activeRequest?.emergencyType}
                </h3>
                <p className="text-xs text-slate-600">
                  Patient: {requester?.name} ({requester?.phone}) · Pickup: {activeRequest?.pickupAddress}
                </p>
              </div>
              <StatusTimeline status={activeTrip.status} />
              {activeHospital && (
                <div className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900">
                  <strong>Destination Hospital:</strong> {activeHospital.name} ({activeTrip.hospitalAckStatus})
                </div>
              )}
              {nextStage && (
                <button
                  type="button"
                  onClick={() => advanceTrip(nextStage.next)}
                  className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {nextStage.label}
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500 shadow-sm">
              No active trip right now. Keep your status Online to receive nearby emergencies.
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Recent Trip History</h3>
            <div className="mt-3 space-y-2">
              {data.tripHistory.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <span>
                    Trip #{t.id} · {t.distanceKm ?? '--'} km
                  </span>
                  <span className="font-semibold text-slate-700">{t.status}</span>
                </div>
              ))}
              {data.tripHistory.length === 0 && (
                <p className="text-xs text-slate-500">No completed trips yet.</p>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <LiveMap
            pickup={
              activeRequest
                ? {
                    latitude: activeRequest.pickupLatitude,
                    longitude: activeRequest.pickupLongitude,
                    label: activeRequest.pickupAddress,
                  }
                : null
            }
            ambulances={ambulance ? [ambulance] : []}
            hospitals={data.nearbyHospitals || []}
            routes={routes}
            heightClass="h-80 sm:h-[430px]"
          />
        </div>
      </div>
    </div>
  );
}
