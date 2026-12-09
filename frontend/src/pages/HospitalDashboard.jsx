import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';
import LiveMap from '../components/LiveMap.jsx';

export default function HospitalDashboard({ socket }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({
    emergencyStatus: 'OPEN',
    emergencyBeds: 10,
    icuBeds: 4,
    ventilators: 3,
    traumaCare: true,
    cardiacCare: true,
    maternityCare: false,
    nicu: false,
    notes: '',
  });
  const [medSummary, setMedSummary] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadDashboard() {
    try {
      const res = await apiRequest('/api/hospital/dashboard');
      setData(res);
      const fac = res.hospital?.latestFacility;
      if (fac) {
        setForm({
          emergencyStatus: fac.emergencyStatus || 'OPEN',
          emergencyBeds: fac.emergencyBeds ?? 0,
          icuBeds: fac.icuBeds ?? 0,
          ventilators: fac.ventilators ?? 0,
          traumaCare: Boolean(fac.traumaCare),
          cardiacCare: Boolean(fac.cardiacCare),
          maternityCare: Boolean(fac.maternityCare),
          nicu: Boolean(fac.nicu),
          notes: fac.notes || '',
        });
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => loadDashboard();
    socket.on('hospital:incoming', onRefresh);
    socket.on('trip:updated', onRefresh);
    socket.on('ambulance:location', onRefresh);
    return () => {
      socket.off('hospital:incoming', onRefresh);
      socket.off('trip:updated', onRefresh);
      socket.off('ambulance:location', onRefresh);
    };
  }, [socket]);

  async function saveFacilities(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/hospital/facilities', {
        method: 'PUT',
        body: {
          ...form,
          emergencyBeds: Number(form.emergencyBeds),
          icuBeds: Number(form.icuBeds),
          ventilators: Number(form.ventilators),
        },
      });
      setMessage('Facility availability updated with your staff timestamp.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function acknowledgeTrip(tripId, decision) {
    setError('');
    try {
      const res = await apiRequest(`/api/hospital/trips/${tripId}/acknowledge`, {
        method: 'POST',
        body: { decision, note: decision === 'ACCEPTED' ? 'ER team ready' : 'Diverted due to capacity' },
      });
      setMessage(
        decision === 'ACCEPTED'
          ? 'Pre-arrival notification acknowledged.'
          : `Declined; reassigned to ${res.reassignedHospital?.name || 'next hospital'}.`
      );
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function viewMedicalSummary(tripId) {
    setError('');
    try {
      const res = await apiRequest(`/api/hospital/trips/${tripId}/medical-summary`);
      setMedSummary({ tripId, ...res.medicalHistory });
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading Hospital Panel...</div>;
  }

  const { hospital, incomingTrips } = data;
  const activeAmbulances = incomingTrips
    .filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status) && t.ambulance)
    .map((t) => t.ambulance);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      {hospital.verificationStatus !== 'VERIFIED' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Hospital Verification Status: <strong>{hospital.verificationStatus}</strong>. Admin approval is
          required before appearing in patient recommendations.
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

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={saveFacilities}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">{hospital.name}</h2>
            <p className="text-xs text-slate-500">
              {hospital.hospitalType} · {hospital.address}
            </p>
            {hospital.latestFacility && (
              <p className="mt-1 text-[11px] text-slate-500">
                Last updated: {new Date(hospital.latestFacility.updatedAt).toLocaleString()} (
                {hospital.latestFacility.isDemoData ? 'Seeded Demo Data' : 'Staff Verified'})
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency Intake</label>
              <select
                value={form.emergencyStatus}
                onChange={(e) => setForm({ ...form, emergencyStatus: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="OPEN">OPEN</option>
                <option value="LIMITED">LIMITED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency Beds</label>
              <input
                type="number"
                min="0"
                value={form.emergencyBeds}
                onChange={(e) => setForm({ ...form, emergencyBeds: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">ICU Beds</label>
              <input
                type="number"
                min="0"
                value={form.icuBeds}
                onChange={(e) => setForm({ ...form, icuBeds: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Ventilators</label>
              <input
                type="number"
                min="0"
                value={form.ventilators}
                onChange={(e) => setForm({ ...form, ventilators: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-medium text-slate-700">
            {[
              ['traumaCare', 'Trauma Care'],
              ['cardiacCare', 'Cardiac Care'],
              ['maternityCare', 'Maternity Care'],
              ['nicu', 'NICU'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>

          <input
            type="text"
            placeholder="Operational notes (e.g. Trauma Bay 2 ready)"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button
            type="submit"
            disabled={hospital.verificationStatus !== 'VERIFIED'}
            className="w-full rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            Update Live Facility Availability
          </button>
        </form>

        <div className="space-y-4 lg:col-span-7">
          <LiveMap
            ambulances={activeAmbulances}
            hospitals={[hospital]}
            heightClass="h-72 sm:h-80"
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Incoming &amp; Recent Ambulances</h3>
            <div className="mt-3 space-y-3">
              {incomingTrips.map((t) => (
                <div key={t.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>
                        Trip #{t.id} · {t.request?.emergencyType} ({t.request?.priority})
                      </strong>
                      <div className="text-slate-600">
                        Ambulance: {t.ambulance?.registrationNumber} ({t.ambulance?.ambulanceType}) ·
                        Driver: {t.driverName} · ETA ~{t.etaSeconds ? Math.ceil(t.etaSeconds / 60) : '--'} min
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700">
                      {t.status} · Ack: {t.hospitalAckStatus}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {t.hospitalAckStatus === 'NOTIFIED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => acknowledgeTrip(t.id, 'ACCEPTED')}
                          className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white"
                        >
                          Acknowledge &amp; Prepare Bay
                        </button>
                        <button
                          type="button"
                          onClick={() => acknowledgeTrip(t.id, 'DECLINED')}
                          className="rounded-lg border border-red-300 bg-red-50 px-3 py-1 font-bold text-red-700"
                        >
                          Decline / Divert
                        </button>
                      </>
                    )}
                    {t.request?.consentMedicalShare && !['COMPLETED', 'CANCELLED'].includes(t.status) && (
                      <button
                        type="button"
                        onClick={() => viewMedicalSummary(t.id)}
                        className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1 font-bold text-blue-800"
                      >
                        View Consented Medical Summary
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {incomingTrips.length === 0 && (
                <p className="text-xs text-slate-500">No incoming ambulances assigned yet.</p>
              )}
            </div>
          </div>

          {medSummary && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
              <div className="font-bold">Consented Medical Summary (Trip #{medSummary.tripId})</div>
              <div className="mt-1">
                Blood Group: <strong>{medSummary.bloodGroup || 'Unknown'}</strong> · Allergies:{' '}
                {(medSummary.allergies || []).join(', ') || 'None'} · Conditions:{' '}
                {(medSummary.chronicConditions || []).join(', ') || 'None'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
