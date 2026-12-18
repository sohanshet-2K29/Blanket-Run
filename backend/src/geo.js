// Bengaluru neighbourhoods used by the demo. Picking an area gives us coordinates
// without needing a geocoding service. Real lat/lng can also be sent directly.
export const AREAS = {
  'Indiranagar': { lat: 12.9784, lng: 77.6408 },
  'Koramangala': { lat: 12.9352, lng: 77.6245 },
  'Whitefield': { lat: 12.9698, lng: 77.75 },
  'Jayanagar': { lat: 12.925, lng: 77.5938 },
  'HSR Layout': { lat: 12.9116, lng: 77.6474 },
  'Malleshwaram': { lat: 13.0035, lng: 77.5646 },
  'Yelahanka': { lat: 13.1007, lng: 77.5963 },
  'Hebbal': { lat: 13.0358, lng: 77.597 },
  'Marathahalli': { lat: 12.9591, lng: 77.6974 },
  'Rajajinagar': { lat: 12.9916, lng: 77.552 },
  'BTM Layout': { lat: 12.9166, lng: 77.6101 },
  'Electronic City': { lat: 12.8452, lng: 77.6602 }
};

export function haversineKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Resolve {area} or {lat,lng} into a validated {area,lat,lng}. Returns null if invalid. */
export function resolveLocation(input = {}) {
  const lat = Number(input.lat), lng = Number(input.lng);
  if (input.lat !== undefined && input.lat !== '' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { area: String(input.area || 'Custom location').slice(0, 60), lat, lng };
  }
  const known = AREAS[input.area];
  return known ? { area: input.area, ...known } : null;
}
