import { io } from 'socket.io-client';

const API_BASE = import.meta.env.VITE_API_URL || '';

export function getStoredAuth() {
  try {
    const raw = localStorage.getItem('rapidaid_auth');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredAuth(auth) {
  localStorage.setItem('rapidaid_auth', JSON.stringify(auth));
}

export function clearStoredAuth() {
  localStorage.removeItem('rapidaid_auth');
}

export async function apiRequest(path, { method = 'GET', body = null, token = null } = {}) {
  const authToken = token ?? getStoredAuth()?.token;
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function createSocketConnection(token) {
  return io(API_BASE || window.location.origin, {
    auth: { token },
    transports: ['websocket', 'polling'],
  });
}
