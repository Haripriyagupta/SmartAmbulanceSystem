import React, { useEffect, useState } from 'react';
import {
  clearStoredAuth,
  createSocketConnection,
  getStoredAuth,
  saveStoredAuth,
} from './api/client.js';
import EmergencyBanner from './components/EmergencyBanner.jsx';
import AuthPage from './pages/AuthPage.jsx';
import UserDashboard from './pages/UserDashboard.jsx';
import DriverDashboard from './pages/DriverDashboard.jsx';
import HospitalDashboard from './pages/HospitalDashboard.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import FamilyTrackPage from './pages/FamilyTrackPage.jsx';

export default function App() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [socket, setSocket] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const trackMatch = window.location.pathname.match(/^\/track\/([a-zA-Z0-9]+)$/);

  useEffect(() => {
    if (!auth?.token) {
      setSocket(null);
      setSocketConnected(false);
      return;
    }
    const s = createSocketConnection(auth.token);
    s.on('connect', () => setSocketConnected(true));
    s.on('disconnect', () => setSocketConnected(false));
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [auth?.token]);

  function handleAuthenticated(data) {
    const next = { token: data.token, user: data.user };
    saveStoredAuth(next);
    setAuth(next);
  }

  function handleLogout() {
    clearStoredAuth();
    setAuth(null);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <EmergencyBanner
        user={auth?.user}
        onLogout={handleLogout}
        socketConnected={socketConnected}
      />

      {trackMatch ? (
        <FamilyTrackPage token={trackMatch[1]} />
      ) : !auth?.user ? (
        <AuthPage onAuthenticated={handleAuthenticated} />
      ) : auth.user.role === 'USER' ? (
        <UserDashboard socket={socket} />
      ) : auth.user.role === 'DRIVER' ? (
        <DriverDashboard socket={socket} />
      ) : auth.user.role === 'HOSPITAL' ? (
        <HospitalDashboard socket={socket} />
      ) : (
        <AdminDashboard socket={socket} />
      )}
    </div>
  );
}
