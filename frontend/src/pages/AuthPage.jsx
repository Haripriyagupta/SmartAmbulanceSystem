import React, { useState } from 'react';
import { apiRequest } from '../api/client.js';

const DEMO_ACCOUNTS = [
  { label: 'Patient (Aarav)', role: 'USER', identifier: 'patient@rapidaid.demo' },
  { label: 'Driver ALS (MP0920200011223)', role: 'DRIVER', licenseNumber: 'MP0920200011223' },
  { label: 'Driver BLS (MP0920190044556)', role: 'DRIVER', licenseNumber: 'MP0920190044556' },
  { label: 'CARE CHL Hospital', role: 'HOSPITAL', identifier: 'carechl@rapidaid.demo' },
  { label: 'MY Hospital (Govt)', role: 'HOSPITAL', identifier: 'myhospital@rapidaid.demo' },
  { label: 'System Admin', role: 'ADMIN', identifier: 'admin@rapidaid.demo' },
];

export default function AuthPage({ onAuthenticated }) {
  const [role, setRole] = useState('USER');
  const [mode, setMode] = useState('LOGIN'); // LOGIN | REGISTER
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [ambulanceType, setAmbulanceType] = useState('BLS');
  const [hospitalType, setHospitalType] = useState('PRIVATE');
  const [address, setAddress] = useState('Vijay Nagar, Indore, MP');
  const [latitude, setLatitude] = useState('22.7533');
  const [longitude, setLongitude] = useState('75.8937');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      if (mode === 'LOGIN') {
        const data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body:
            role === 'DRIVER'
              ? { role: 'DRIVER', licenseNumber, password }
              : { role, identifier, password },
        });
        onAuthenticated(data);
      } else if (role === 'USER') {
        const data = await apiRequest('/api/auth/register/user', {
          method: 'POST',
          body: { name, phone, email, password },
        });
        onAuthenticated(data);
      } else if (role === 'DRIVER') {
        const data = await apiRequest('/api/auth/register/driver', {
          method: 'POST',
          body: {
            name,
            phone,
            email,
            password,
            licenseNumber,
            registrationNumber,
            ambulanceType,
          },
        });
        setMessage(data.message);
        onAuthenticated(data);
      } else if (role === 'HOSPITAL') {
        const data = await apiRequest('/api/auth/register/hospital', {
          method: 'POST',
          body: {
            repName: name,
            phone,
            email,
            password,
            hospitalName: name,
            registrationNumber,
            hospitalType,
            address,
            latitude: Number(latitude),
            longitude: Number(longitude),
          },
        });
        setMessage(data.message);
        onAuthenticated(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(acc) {
    setMode('LOGIN');
    setRole(acc.role);
    setPassword('Demo@1234');
    setError('');
    if (acc.role === 'DRIVER') {
      setLicenseNumber(acc.licenseNumber);
      setIdentifier('');
    } else {
      setIdentifier(acc.identifier);
      setLicenseNumber('');
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-3">
          <div className="mb-4 flex flex-wrap gap-2">
            {['USER', 'DRIVER', 'HOSPITAL', 'ADMIN'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRole(r);
                  if (r === 'ADMIN') setMode('LOGIN');
                  setError('');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  role === r
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {r === 'USER' ? 'Patient / SOS' : r}
              </button>
            ))}
          </div>

          {role !== 'ADMIN' && (
            <div className="mb-5 flex border-b border-slate-200 text-sm font-semibold">
              <button
                type="button"
                onClick={() => setMode('LOGIN')}
                className={`pb-2 pr-4 ${
                  mode === 'LOGIN' ? 'border-b-2 border-red-600 text-red-600' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('REGISTER')}
                className={`px-4 pb-2 ${
                  mode === 'REGISTER' ? 'border-b-2 border-red-600 text-red-600' : 'text-slate-500'
                }`}
              >
                Register {role}
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}
          {message && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'LOGIN' ? (
              <>
                {role === 'DRIVER' ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Driving License Number (Driver Login)
                    </label>
                    <input
                      type="text"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="e.g. MP0920200011223"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email or Mobile Number
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. patient@rapidaid.demo"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {role === 'HOSPITAL' ? 'Hospital Name' : 'Full Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Mobile Number</label>
                    <input
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                    <input
                      type="email"
                      required={role === 'HOSPITAL'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Password (min 6 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {role === 'DRIVER' && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Driving License No.
                      </label>
                      <input
                        type="text"
                        required
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                        placeholder="MP09..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Vehicle Reg. No.
                      </label>
                      <input
                        type="text"
                        required
                        value={registrationNumber}
                        onChange={(e) => setRegistrationNumber(e.target.value)}
                        placeholder="MP09FA1099"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                      <select
                        value={ambulanceType}
                        onChange={(e) => setAmbulanceType(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="BLS">BLS (Basic Life Support)</option>
                        <option value="ALS">ALS (Advanced Life Support)</option>
                      </select>
                    </div>
                  </div>
                )}

                {role === 'HOSPITAL' && (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Hospital Reg. No.
                        </label>
                        <input
                          type="text"
                          required
                          value={registrationNumber}
                          onChange={(e) => setRegistrationNumber(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Type</label>
                        <select
                          value={hospitalType}
                          onChange={(e) => setHospitalType(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        >
                          <option value="PRIVATE">Private</option>
                          <option value="GOVT">Government</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Indore Address
                      </label>
                      <input
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Latitude</label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={latitude}
                          onChange={(e) => setLatitude(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Longitude</label>
                        <input
                          type="number"
                          step="any"
                          required
                          value={longitude}
                          onChange={(e) => setLongitude(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
            >
              {loading ? 'Please wait...' : mode === 'LOGIN' ? `Sign in as ${role}` : `Create ${role} Account`}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="text-sm font-bold text-slate-900">Indore Demo Quick-Login</h2>
          <p className="mt-1 text-xs text-slate-500">
            Click any seeded Indore demo account below to pre-fill credentials (Password:{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">Demo@1234</code>).
          </p>
          <div className="mt-4 space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.label}
                type="button"
                onClick={() => fillDemo(acc)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:border-red-300 hover:bg-red-50/40"
              >
                <span className="font-semibold text-slate-800">{acc.label}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  {acc.role}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
            <strong>Demo Policy:</strong> Driver accounts authenticate using Driving License Number +
            Password. Seeded Indore hospitals &amp; simulated GPS tracks are clearly flagged as prototype
            data.
          </div>
        </div>
      </div>
    </div>
  );
}
