import React from 'react';

export default function EmergencyBanner({ user, onLogout, socketConnected }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="bg-red-700 px-4 py-1.5 text-center text-xs font-medium text-white sm:text-sm">
        <span>
          If this is a life-threatening emergency, also call{' '}
          <a href="tel:112" className="underline font-bold hover:text-red-100">
            112
          </a>{' '}
          /{' '}
          <a href="tel:108" className="underline font-bold hover:text-red-100">
            108
          </a>
          . RapidAid is a coordination prototype, not a replacement for official emergency services.
        </span>
      </div>

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 font-bold text-white shadow-sm">
            +
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                RapidAid · Smart Ambulance System
              </h1>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Indore Demo
              </span>
            </div>
            <p className="text-xs text-slate-500">
              GPS Dispatch · Hospital Scoring · Live Socket.IO Tracking
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user && (
            <>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  socketConnected
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    socketConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                {socketConnected ? 'Live Sync' : 'Connecting...'}
              </span>

              <div className="text-right text-xs">
                <div className="font-semibold text-slate-800">{user.name}</div>
                <div className="text-slate-500">{user.role}</div>
              </div>

              <button
                onClick={onLogout}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
