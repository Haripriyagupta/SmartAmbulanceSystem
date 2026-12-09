import React, { useEffect, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { apiRequest } from '../api/client.js';
import LiveMap from '../components/LiveMap.jsx';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

export default function AdminDashboard({ socket }) {
  const [overview, setOverview] = useState(null);
  const [tab, setTab] = useState('MONITOR'); // MONITOR | VERIFY | REQUESTS | COMPLAINTS | AUDIT
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadOverview() {
    try {
      const res = await apiRequest('/api/admin/overview');
      setOverview(res);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => loadOverview();
    socket.on('ambulance:location', onRefresh);
    socket.on('admin:request_updated', onRefresh);
    socket.on('admin:ambulance_updated', onRefresh);
    socket.on('admin:hospital_updated', onRefresh);
    return () => {
      socket.off('ambulance:location', onRefresh);
      socket.off('admin:request_updated', onRefresh);
      socket.off('admin:ambulance_updated', onRefresh);
      socket.off('admin:hospital_updated', onRefresh);
    };
  }, [socket]);

  async function verifyDriver(driverId, verificationStatus) {
    try {
      await apiRequest(`/api/admin/drivers/${driverId}/verify`, {
        method: 'POST',
        body: { verificationStatus, remarks: `Reviewed by admin (${verificationStatus})` },
      });
      setMessage(`Driver #${driverId} marked ${verificationStatus}.`);
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  }

  async function verifyHospital(hospitalId, verificationStatus) {
    try {
      await apiRequest(`/api/admin/hospitals/${hospitalId}/verify`, {
        method: 'POST',
        body: { verificationStatus },
      });
      setMessage(`Hospital #${hospitalId} marked ${verificationStatus}.`);
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  }

  async function resolveComplaint(id) {
    try {
      await apiRequest(`/api/admin/complaints/${id}/resolve`, {
        method: 'POST',
        body: { status: 'RESOLVED', resolution: 'Reviewed and resolved by Admin desk.' },
      });
      setMessage(`Complaint #${id} resolved.`);
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!overview) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading Admin Control Center...</div>;
  }

  const { analytics, ambulances, hospitals, drivers, requests, complaints, auditLogs } = overview;
  const { totals, byCategory, ambulanceUtilization } = analytics;

  const categoryChartData = {
    labels: Object.keys(byCategory).length ? Object.keys(byCategory) : ['GENERAL'],
    datasets: [
      {
        label: 'Emergency Requests by Category',
        data: Object.keys(byCategory).length ? Object.values(byCategory) : [0],
        backgroundColor: ['#dc2626', '#ea580c', '#2563eb', '#059669', '#64748b'],
        borderRadius: 6,
      },
    ],
  };

  const utilChartData = {
    labels: ['Available', 'Busy', 'Offline'],
    datasets: [
      {
        data: [
          ambulanceUtilization.AVAILABLE || 0,
          ambulanceUtilization.BUSY || 0,
          ambulanceUtilization.OFFLINE || 0,
        ],
        backgroundColor: ['#059669', '#d97706', '#94a3b8'],
      },
    ],
  };

  const activePickup = requests.find((r) => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status));

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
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

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {[
          ['Patients', totals.users],
          ['Verified Drivers', `${totals.verifiedDrivers}/${totals.drivers}`],
          ['Available Ambulances', `${totals.availableAmbulances}/${totals.ambulances}`],
          ['Busy Ambulances', totals.busyAmbulances],
          ['Active Emergencies', totals.activeRequests],
          ['Avg ETA (min)', totals.avgEtaMinutes],
        ].map(([label, val]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-slate-500">{label}</div>
            <div className="mt-1 text-xl font-extrabold text-slate-900">{val}</div>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          ['MONITOR', 'Centralized Live Map & Analytics'],
          ['VERIFY', 'Driver & Hospital Verification'],
          ['REQUESTS', 'Emergency Requests'],
          ['COMPLAINTS', 'Complaints'],
          ['AUDIT', 'Audit Logs'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
              tab === key
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'MONITOR' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <LiveMap
              pickup={
                activePickup
                  ? {
                      latitude: activePickup.pickupLatitude,
                      longitude: activePickup.pickupLongitude,
                      label: `Active #${activePickup.id}: ${activePickup.pickupAddress}`,
                    }
                  : null
              }
              ambulances={ambulances}
              hospitals={hospitals}
              heightClass="h-96 sm:h-[460px]"
            />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Emergency Categories (Chart.js)
              </h3>
              <Bar data={categoryChartData} options={{ responsive: true, plugins: { legend: { display: false } } }} />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Fleet Utilization
              </h3>
              <div className="mx-auto max-w-[220px]">
                <Doughnut data={utilChartData} />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'VERIFY' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Driver Verification Queue</h3>
            <div className="mt-3 space-y-2.5">
              {drivers.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <strong>{d.name}</strong> · License: {d.licenseMasked}
                    <div className="text-slate-500">
                      Vehicle: {d.ambulance?.registrationNumber} ({d.ambulance?.ambulanceType}) · Status:{' '}
                      <strong>{d.verificationStatus}</strong>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => verifyDriver(d.id, 'VERIFIED')}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => verifyDriver(d.id, 'REJECTED')}
                      className="rounded-lg bg-red-100 px-2.5 py-1 font-bold text-red-700"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Hospital Verification Queue</h3>
            <div className="mt-3 space-y-2.5">
              {hospitals.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <strong>{h.name}</strong> ({h.hospitalType})
                    <div className="text-slate-500">
                      Reg: {h.registrationNumber} · Status: <strong>{h.verificationStatus}</strong>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => verifyHospital(h.id, 'VERIFIED')}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => verifyHospital(h.id, 'REJECTED')}
                      className="rounded-lg bg-red-100 px-2.5 py-1 font-bold text-red-700"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'REQUESTS' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">All Emergency Requests</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Mode / Type</th>
                  <th className="py-2 pr-3">Pickup</th>
                  <th className="py-2 pr-3">Class</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold">#{r.id}</td>
                    <td className="py-2 pr-3">
                      {r.bookingMode} · {r.emergencyType}
                    </td>
                    <td className="py-2 pr-3">{r.pickupAddress}</td>
                    <td className="py-2 pr-3">{r.recommendedAmbulanceType}</td>
                    <td className="py-2 pr-3 font-semibold">{r.status}</td>
                    <td className="py-2 pr-3">
                      {r.suspiciousFlag ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          DUPLICATE CHECK
                        </span>
                      ) : (
                        'Normal'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'COMPLAINTS' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Complaints &amp; Feedback</h3>
          {complaints.length === 0 && <p className="text-xs text-slate-500">No complaints submitted.</p>}
          {complaints.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
              <div>
                <strong>
                  #{c.id} · {c.category}
                </strong>{' '}
                ({c.status})
                <p className="text-slate-600">{c.description}</p>
              </div>
              {c.status === 'OPEN' && (
                <button
                  type="button"
                  onClick={() => resolveComplaint(c.id)}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white"
                >
                  Mark Resolved
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'AUDIT' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Security &amp; Privileged Access Audit Logs</h3>
          <div className="mt-3 space-y-1.5 text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="flex flex-wrap justify-between border-b border-slate-100 py-1.5">
                <span>
                  <strong>{l.action}</strong> ({l.resourceType} #{l.resourceId}) by {l.actorRole} #
                  {l.actorUserId}
                </span>
                <span className="text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
