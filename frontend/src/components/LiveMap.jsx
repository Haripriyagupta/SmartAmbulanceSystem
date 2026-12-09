import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

const INDORE_CENTER = [22.7196, 75.8577];

function makeDivIcon(html, className = '') {
  return L.divIcon({
    html,
    className: `bg-transparent border-0 ${className}`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

export default function LiveMap({
  pickup = null,
  ambulances = [],
  hospitals = [],
  routes = [],
  onSelectPickup = null,
  heightClass = 'h-80 sm:h-96',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: pickup ? [pickup.latitude, pickup.longitude] : INDORE_CENTER,
      zoom: 13,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e) => {
      if (onSelectPickup) {
        onSelectPickup({
          latitude: Number(e.latlng.lat.toFixed(6)),
          longitude: Number(e.latlng.lng.toFixed(6)),
        });
      }
    };

    if (onSelectPickup) {
      map.on('click', handleClick);
    }
    return () => {
      map.off('click', handleClick);
    };
  }, [onSelectPickup]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();
    const bounds = [];

    if (pickup && typeof pickup.latitude === 'number' && typeof pickup.longitude === 'number') {
      const icon = makeDivIcon(
        `<div style="background:#dc2626;color:#fff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">P</div>`
      );
      L.marker([pickup.latitude, pickup.longitude], { icon })
        .bindPopup(`<strong>Pickup Location</strong><br/>${pickup.label || 'Patient GPS'}`)
        .addTo(group);
      bounds.push([pickup.latitude, pickup.longitude]);
    }

    for (const amb of ambulances) {
      if (typeof amb.latitude !== 'number' || typeof amb.longitude !== 'number') continue;
      const color =
        amb.availability === 'BUSY'
          ? '#d97706'
          : amb.availability === 'AVAILABLE'
            ? '#059669'
            : '#64748b';
      const icon = makeDivIcon(
        `<div style="background:${color};color:#fff;padding:2px 6px;border-radius:8px;font-weight:700;font-size:10px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);white-space:nowrap">${amb.ambulanceType || 'AMB'}</div>`
      );
      const gpsLabel = amb.isSimulatedGps ? 'Simulated GPS' : 'Live Device GPS';
      L.marker([amb.latitude, amb.longitude], { icon })
        .bindPopup(
          `<strong>${amb.registrationNumber} (${amb.ambulanceType})</strong><br/>Status: ${amb.availability}<br/>${gpsLabel}`
        )
        .addTo(group);
      bounds.push([amb.latitude, amb.longitude]);
    }

    for (const hosp of hospitals) {
      if (typeof hosp.latitude !== 'number' || typeof hosp.longitude !== 'number') continue;
      const icon = makeDivIcon(
        `<div style="background:#2563eb;color:#fff;width:24px;height:24px;border-radius:6px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">H</div>`
      );
      L.marker([hosp.latitude, hosp.longitude], { icon })
        .bindPopup(
          `<strong>${hosp.name}</strong><br/>${hosp.hospitalType} · Intake: ${hosp.emergencyStatus}<br/>${hosp.address || ''}`
        )
        .addTo(group);
    }

    for (const route of routes) {
      if (Array.isArray(route.geometry) && route.geometry.length >= 2) {
        L.polyline(route.geometry, {
          color: route.color || '#dc2626',
          weight: 4,
          opacity: 0.85,
          dashArray: route.dashed ? '6 6' : undefined,
        }).addTo(group);
      }
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [35, 35], maxZoom: 15 });
    }
  }, [pickup, ambulances, hospitals, routes]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Pickup
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Available Ambulance
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Busy Ambulance
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-blue-600" /> Verified Hospital
          </span>
        </div>
        {onSelectPickup && (
          <span className="font-medium text-blue-700">Tip: Click anywhere on the map to adjust pickup</span>
        )}
      </div>
    </div>
  );
}
