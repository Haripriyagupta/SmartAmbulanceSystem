/**
 * Fetch real hospital and clinic coordinates in Indore, Madhya Pradesh
 * via OpenStreetMap Overpass API.
 *
 * Usage:
 *   node database/scripts/fetch-indore-hospitals.mjs
 *
 * Outputs:
 *   - database/data/indore_hospitals_osm.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../data/indore_hospitals_osm.json');

// Bounding box covering Indore urban area (approx 22.62..22.82, 75.78..75.97)
const OVERPASS_QUERY = `
[out:json][timeout:30];
(
  node["amenity"="hospital"](22.62,75.78,22.82,75.97);
  way["amenity"="hospital"](22.62,75.78,22.82,75.97);
  relation["amenity"="hospital"](22.62,75.78,22.82,75.97);
);
out center tags;
`.trim();

async function fetchIndoreHospitals() {
  const endpoint = 'https://overpass-api.de/api/interpreter';
  console.log('Querying Overpass API for Indore hospitals...');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ data: OVERPASS_QUERY }),
  });

  if (!res.ok) {
    throw new Error(`Overpass API failed: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  const elements = Array.isArray(data.elements) ? data.elements : [];

  const hospitals = elements
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      const tags = el.tags || {};
      if (!lat || !lon || !tags.name) return null;

      return {
        osmId: `${el.type}/${el.id}`,
        name: tags.name,
        address:
          [tags['addr:street'], tags['addr:suburb'], tags['addr:city'] || 'Indore']
            .filter(Boolean)
            .join(', ') || 'Indore, Madhya Pradesh',
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        phone: tags.phone || tags['contact:phone'] || 'N/A',
        operatorType: tags['operator:type'] === 'government' ? 'GOVT' : 'PRIVATE',
        emergencyTag: tags.emergency || 'unknown',
        dataSource: 'OSM_OVERPASS',
      };
    })
    .filter(Boolean);

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(hospitals, null, 2), 'utf8');
  console.log(`Saved ${hospitals.length} Indore hospitals to ${OUT_FILE}`);
}

fetchIndoreHospitals().catch((err) => {
  console.error('Failed to fetch Overpass hospitals:', err.message);
  process.exitCode = 1;
});
