import React from 'react';

const STAGES = [
  { key: 'OFFERED', label: 'Offered' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'DRIVER_EN_ROUTE', label: 'En Route' },
  { key: 'DRIVER_ARRIVED', label: 'At Pickup' },
  { key: 'PATIENT_ONBOARD', label: 'Onboard' },
  { key: 'HOSPITAL_NOTIFIED', label: 'Hospital Alerted' },
  { key: 'ARRIVED_AT_HOSPITAL', label: 'At Hospital' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function StatusTimeline({ status }) {
  if (status === 'CANCELLED' || status === 'EXPIRED') {
    return (
      <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
        Trip Status: {status}
      </div>
    );
  }

  const effectiveIdx =
    status === 'HOSPITAL_ACCEPTED' || status === 'HOSPITAL_DECLINED'
      ? STAGES.findIndex((s) => s.key === 'HOSPITAL_NOTIFIED')
      : STAGES.findIndex((s) => s.key === status);

  return (
    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
      {STAGES.map((stage, idx) => {
        const done = effectiveIdx >= idx;
        return (
          <div
            key={stage.key}
            className={`rounded-md px-2 py-1.5 text-center text-[11px] font-semibold transition ${
              done
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            {stage.label}
          </div>
        );
      })}
    </div>
  );
}
