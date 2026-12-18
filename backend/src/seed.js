// Realistic Bengaluru demo data. Dates are relative to "now" so the demo never expires.
// It reproduces the Hope Shelter scenario: 100 blankets required, 20 in stock (shortage 80),
// four nearby donors offering 20 + 15 + 30 + 20 = 85 blankets.
import * as D from './domain.js';
import { AREAS } from './geo.js';
import { hashPassword } from './auth.js';

const hours = (h, from = new Date()) => new Date(from.getTime() + h * 3600 * 1000).toISOString();
const person = (userId, name, email, role, area, extra = {}) => ({
  userId, name, email, role, area, address: `${area}, Bengaluru`, ...AREAS[area],
  ...(role === 'SHELTER' ? { verified: false } : {}), active: true, createdAt: new Date().toISOString(), ...extra
});

export const DEMO_PASSWORD = 'winter2026';
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@blanketrun.demo';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || DEMO_PASSWORD;

let demoHash;
export function buildSeed(now = new Date()) {
  demoHash ||= hashPassword(DEMO_PASSWORD); // hashed once; every demo account shares the demo password
  const db = {
    users: [
      person('ADM101', 'Blanket Run Admin', ADMIN_EMAIL, 'ADMIN', 'Indiranagar'),
      person('CP101', 'Rahul Sharma', 'donor@blanketrun.demo', 'COLLECTION_POINT', 'Indiranagar', { address: '14, 12th Main, Indiranagar, Bengaluru' }),
      person('CP102', 'Priya Nair', 'priya@blanketrun.demo', 'COLLECTION_POINT', 'Jayanagar', { address: '221, 4th Block, Jayanagar, Bengaluru' }),
      person('CP103', 'Aman Verma', 'aman@blanketrun.demo', 'COLLECTION_POINT', 'Whitefield', { address: 'Brigade Metropolis, Whitefield, Bengaluru' }),
      person('CP104', 'Neha Rao', 'neha@blanketrun.demo', 'COLLECTION_POINT', 'HSR Layout', { address: 'Sector 2, HSR Layout, Bengaluru' }),
      person('SHL101', 'Hope Shelter', 'ngo@blanketrun.demo', 'SHELTER', 'Koramangala', { verified: true, address: '80 Feet Road, Koramangala, Bengaluru' }),
      person('SHL102', 'Asha Night Shelter', 'asha@blanketrun.demo', 'SHELTER', 'Malleshwaram', { verified: true, address: '8th Cross, Malleshwaram, Bengaluru' }),
      person('SHL103', 'Sunrise Care Home', 'sunrise@blanketrun.demo', 'SHELTER', 'Yelahanka', { verified: false, address: 'Yelahanka New Town, Bengaluru' }),
      person('VOL101', 'Aarav Menon', 'volunteer@blanketrun.demo', 'VOLUNTEER', 'Indiranagar'),
      person('VOL102', 'Mira Kapoor', 'mira@blanketrun.demo', 'VOLUNTEER', 'Koramangala'),
      person('VOL103', 'Dev Patel', 'dev@blanketrun.demo', 'VOLUNTEER', 'HSR Layout')
    ],
    donations: [], requirements: [], allocations: [], deliveries: [], notifications: []
  };
  const byId = (id) => db.users.find((u) => u.userId === id);
  const donate = (collectionPointId, itemType, quantity, condition, startsInHours = 0) =>
    D.createDonation(db, byId(collectionPointId), { itemType, quantity, condition, area: byId(collectionPointId).area, address: byId(collectionPointId).address,
      availableFrom: hours(startsInHours, now), availableUntil: hours(24 * 10, now) });

  // The four donors from the brief (85 blankets in total)
  donate('CP101', 'Blanket', 20, 'Good');
  donate('CP102', 'Blanket', 15, 'New');
  donate('CP103', 'Blanket', 30, 'Good', 4);
  donate('CP104', 'Blanket', 20, 'Usable');
  const jackets = donate('CP101', 'Jacket', 25, 'New');
  donate('CP104', 'Sweater', 30, 'Good');

  const hope = D.createRequirement(db, byId('SHL101'), { itemType: 'Blanket', quantity: 100, currentStock: 20, urgency: 'High', requiredBy: hours(24 * 3, now) });
  const asha = D.createRequirement(db, byId('SHL102'), { itemType: 'Jacket', quantity: 40, currentStock: 5, urgency: 'Critical', requiredBy: hours(48, now) });
  D.createRequirement(db, byId('SHL102'), { itemType: 'Sweater', quantity: 25, currentStock: 0, urgency: 'Normal', requiredBy: hours(24 * 6, now) });
  void hope;

  // One finished, verified delivery so the impact numbers and certificate are visible from the start.
  const line = D.allocate(db, byId('ADM101'), { requirementId: asha.requirementId, donationId: jackets.donationId, quantity: 10 });
  D.claimDelivery(db, byId('VOL101'), line.deliveryId);
  D.updateDelivery(db, byId('VOL101'), line.deliveryId, { status: 'PICKED_UP' });
  D.updateDelivery(db, byId('VOL101'), line.deliveryId, { status: 'DELIVERED' });
  D.verifyDelivery(db, byId('SHL102'), line.deliveryId, db.deliveries.find((d) => d.deliveryId === line.deliveryId).token);
 for (const u of db.users) {
  u.passwordHash = u.role === 'ADMIN'
    ? hashPassword(ADMIN_PASSWORD)
    : demoHash;
}
  db.notifications = []; // start the demo with a clean inbox
  return db;
}

/** Empty platform: only the admin account. People register themselves; the admin verifies NGOs. */
export function buildCleanSeed() {
const admin = person('ADM101', 'Blanket Run Admin', ADMIN_EMAIL, 'ADMIN', 'Indiranagar');
admin.passwordHash = hashPassword(ADMIN_PASSWORD);
  return { users: [admin], donations: [], requirements: [], allocations: [], deliveries: [], notifications: [] };
}
