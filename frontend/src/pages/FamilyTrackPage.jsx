import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';
import LiveMap from '../components/LiveMap.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';

export default function FamilyTrackPage({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function poll() {
      try {
        const res = await apiRequest(`/api/user/track/${token}`);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    poll();
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [token]);

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm font-semibold text-red-700">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading live tracking...</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Family Live Emergency Tracker · Request #{data.request.id}
            </h2>
            <p className="text-xs text-slate-600">
              Emergency: {data.request.emergencyType} · Pickup: {data.request.pickupAddress}
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">
            {data.request.status}
          </span>
        </div>
        <StatusTimeline status={data.request.status} />
      </div>

      <LiveMap
        pickup={{
          latitude: data.request.pickupLatitude,
          longitude: data.request.pickupLongitude,
          label: data.request.pickupAddress,
        }}
        ambulances={data.ambulance ? [data.ambulance] : []}
        hospitals={data.hospital ? [data.hospital] : []}
        heightClass="h-96"
      />
    </div>
  );
}
