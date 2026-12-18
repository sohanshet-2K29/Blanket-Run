import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/seed.js';
import * as D from '../src/domain.js';
import { route } from '../src/router.js';
import { diffDb } from '../src/diff.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../src/auth.js';

const fresh = () => buildSeed();
const u = (db, id) => db.users.find((x) => x.userId === id);
const hope = (db) => db.requirements.find((n) => n.shelterName === 'Hope Shelter');

test('only donors list donations; only verified NGOs post requirements', () => {
  const db = fresh();
  assert.throws(() => D.createDonation(db, u(db, 'VOL101'), { itemType: 'Blanket', quantity: 5, area: 'Indiranagar', address: 'x' }), /Only donors/);
  assert.throws(() => D.createRequirement(db, u(db, 'SHL103'), { itemType: 'Blanket', quantity: 5, requiredBy: new Date(Date.now() + 864e5).toISOString() }), /verification/);
  D.setNgoVerified(db, u(db, 'ADM101'), 'SHL103', true);
  const n = D.createRequirement(db, u(db, 'SHL103'), { itemType: 'Blanket', quantity: 5, requiredBy: new Date(Date.now() + 864e5).toISOString() });
  assert.equal(n.shortage, 5);
  assert.throws(() => D.setNgoVerified(db, u(db, 'SHL101'), 'SHL103', true), /Only admins/);
});

test('input validation rejects bad quantity, item type and location', () => {
  const db = fresh(), donor = u(db, 'CP101');
  const ok = { itemType: 'Blanket', quantity: 5, area: 'Indiranagar', address: 'x' };
  assert.throws(() => D.createDonation(db, donor, { ...ok, quantity: 0 }), /whole number/);
  assert.throws(() => D.createDonation(db, donor, { ...ok, quantity: 2.5 }), /whole number/);
  assert.throws(() => D.createDonation(db, donor, { ...ok, itemType: 'Car' }), /Blanket, Jacket/);
  assert.throws(() => D.createDonation(db, donor, { ...ok, area: 'Atlantis' }), /pickup area/);
  assert.throws(() => D.createDonation(db, donor, { ...ok, photoUrl: 'http://evil/x.png' }), /image upload/);
});

test('full workflow: match -> claim -> pickup -> deliver -> NGO verifies with code', () => {
  const db = fresh(), ngo = u(db, 'SHL101'), vol = u(db, 'VOL101'), n = hope(db);
  const res = D.autoMatch(db, ngo, n.requirementId);
  assert.equal(res.allocated, 80);
  assert.equal(n.status, 'PARTIALLY_FULFILLED');
  const blanketsLeft = db.donations.filter((d) => d.itemType === 'Blanket').reduce((s, d) => s + d.availableQuantity, 0);
  assert.equal(blanketsLeft, 5);
  const del = res.deliveries[0];
  D.claimDelivery(db, vol, del.deliveryId);
  assert.throws(() => D.claimDelivery(db, u(db, 'VOL102'), del.deliveryId), /already been claimed/);
  assert.throws(() => D.updateDelivery(db, vol, del.deliveryId, { status: 'DELIVERED' }), /Invalid status/);
  D.updateDelivery(db, vol, del.deliveryId, { status: 'PICKED_UP' });
  D.updateDelivery(db, vol, del.deliveryId, { status: 'DELIVERED' });
  const raw = db.deliveries.find((d) => d.deliveryId === del.deliveryId);
  assert.throws(() => D.verifyDelivery(db, ngo, del.deliveryId, 'BR-0000-0000'), /does not match/);
  assert.throws(() => D.verifyDelivery(db, u(db, 'SHL102'), del.deliveryId, raw.token), /another organisation/);
  const before = n.quantityVerified;
  D.verifyDelivery(db, ngo, del.deliveryId, raw.token.toLowerCase());
  assert.equal(n.quantityVerified, before + raw.quantity);
  assert.throws(() => D.verifyDelivery(db, ngo, del.deliveryId, raw.token), /already confirmed/);
});

test('cannot over-allocate stock or a requirement', () => {
  const db = fresh(), ngo = u(db, 'SHL101'), n = hope(db);
  const d = db.donations.find((x) => x.itemType === 'Blanket' && x.availableQuantity === 30);
  assert.throws(() => D.allocate(db, ngo, { requirementId: n.requirementId, donationId: d.donationId, quantity: 31 }), /Not enough/);
  D.allocate(db, ngo, { requirementId: n.requirementId, donationId: d.donationId, quantity: 30 });
  D.autoMatch(db, ngo, n.requirementId);
  assert.throws(() => D.autoMatch(db, ngo, n.requirementId), /no remaining shortage/);
  assert.throws(() => D.allocate(db, ngo, { requirementId: n.requirementId, donationId: d.donationId, quantity: 1 }), /Not enough|already been covered/);
});

test('privacy: volunteers see areas only until they accept; token only for assigned volunteer', () => {
  const db = fresh(), ngo = u(db, 'SHL101');
  const { deliveries } = D.autoMatch(db, ngo, hope(db).requirementId);
  const id = deliveries[0].deliveryId;
  const before = D.listDeliveries(db, u(db, 'VOL102')).find((d) => d.deliveryId === id);
  assert.equal(before.pickupAddress, undefined); assert.equal(before.dropAddress, undefined); assert.equal(before.token, undefined);
  assert.ok(before.pickupArea && before.dropArea);
  D.claimDelivery(db, u(db, 'VOL102'), id);
  const mine = D.listDeliveries(db, u(db, 'VOL102')).find((d) => d.deliveryId === id);
  assert.ok(mine.pickupAddress && mine.dropAddress && mine.token);
  const other = D.listDeliveries(db, u(db, 'VOL101')).find((d) => d.deliveryId === id);
  assert.equal(other, undefined); // claimed by someone else, so it disappears from the open list
  const ngoView = D.listDeliveries(db, ngo).find((d) => d.deliveryId === id);
  assert.equal(ngoView.token, undefined); assert.equal(ngoView.pickupAddress, undefined); assert.ok(ngoView.dropAddress);
  assert.throws(() => D.listDonations(db, ngo), /private/);
});

test('rejecting a task hides it only for that volunteer', () => {
  const db = fresh();
  const { deliveries } = D.autoMatch(db, u(db, 'SHL101'), hope(db).requirementId);
  D.declineDelivery(db, u(db, 'VOL101'), deliveries[0].deliveryId);
  assert.equal(D.listDeliveries(db, u(db, 'VOL101')).some((d) => d.deliveryId === deliveries[0].deliveryId), false);
  assert.equal(D.listDeliveries(db, u(db, 'VOL102')).some((d) => d.deliveryId === deliveries[0].deliveryId), true);
});

test('admin auto-allocation serves the most urgent requirement first and notifies people', () => {
  const db = fresh();
  const { results } = D.autoAllocateAll(db, u(db, 'ADM101'));
  assert.ok(results.length >= 1);
  assert.ok(db.notifications.some((n) => n.userId === 'CP101'));
  assert.ok(db.notifications.some((n) => n.userId === 'VOL101'));
  assert.throws(() => D.autoAllocateAll(db, u(db, 'SHL101')), /Only admins/);
});

test('router wires endpoints and returns 404 for unknown routes', () => {
  const db = fresh();
  assert.equal(route(db, u(db, 'ADM101'), 'GET', '/dashboard/stats').body.stats.verifiedDeliveries, 1);
  assert.equal(route(db, u(db, 'CP101'), 'GET', '/heatmap').body.items[0].shortage > 0, true);
  assert.throws(() => route(db, u(db, 'CP101'), 'GET', '/nope'), /not found/);
});

test('diffDb emits only changed records with optimistic-lock versions', () => {
  const db = fresh();
  const before = structuredClone(db);
  D.autoMatch(db, u(db, 'SHL101'), hope(db).requirementId);
  const writes = diffDb(before, db);
  const kinds = writes.reduce((m, w) => ({ ...m, [w.coll]: (m[w.coll] || 0) + 1 }), {});
  assert.equal(kinds.requirements, 1); assert.ok(kinds.deliveries >= 1); assert.ok(kinds.donations >= 1);
  assert.equal(writes.find((w) => w.coll === 'requirements').expected, 0);
  assert.equal(writes.find((w) => w.coll === 'deliveries').expected, null);
  assert.equal(writes.find((w) => w.coll === 'requirements').item.version, 1);
  assert.equal(writes.some((w) => w.coll === 'users'), false);
});

test('registration: three roles only, unique email, shelters start unverified', () => {
  const db = fresh();
  const base = { name: 'Green Park Society', email: 'Hello@Example.com', role: 'COLLECTION_POINT', area: 'Hebbal', address: '5 Park Rd' };
  const cp = D.registerUser(db, base);
  assert.equal(cp.email, 'hello@example.com'); assert.equal(cp.verified, undefined);
  assert.throws(() => D.registerUser(db, { ...base, email: 'hello@example.com' }), /already exists/);
  assert.throws(() => D.registerUser(db, { ...base, email: 'a@b.co', role: 'ADMIN' }), /Donor, NGO or Volunteer/);
  assert.throws(() => D.registerUser(db, { ...base, email: 'nope' }), /valid email/);
  assert.throws(() => D.registerUser(db, { ...base, email: 'c@d.co', area: 'Mars' }), /area/);
  assert.equal(D.registerUser(db, { ...base, email: 's@d.co', role: 'SHELTER' }).verified, false);
});

test('profile update changes name/phone/area but never role or verification', () => {
  const db = fresh(), shelter = u(db, 'SHL103');
  const out = D.updateProfile(db, shelter, { name: 'Sunrise Home', phone: '9999999999', area: 'Hebbal', role: 'ADMIN', verified: true });
  assert.equal(out.role, 'SHELTER'); assert.equal(out.verified, false); assert.equal(out.area, 'Hebbal'); assert.equal(out.passwordHash, undefined);
  assert.ok(Math.abs(out.lat - 13.0358) < 0.001);
});

test('JWT: valid token verifies; tampered, expired or garbage tokens are rejected', () => {
  const t = signToken({ userId: 'CP101', role: 'COLLECTION_POINT' });
  assert.equal(verifyToken(t).sub, 'CP101');
  const [h, b, s] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'ADM101', role: 'ADMIN', exp: 9999999999 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forged}.${s}`), null);
  assert.equal(verifyToken('abc.def.ghi'), null); assert.equal(verifyToken(''), null);
  const expired = { ...JSON.parse(Buffer.from(b, 'base64url')), exp: 1 };
  assert.equal(verifyToken(`${h}.${Buffer.from(JSON.stringify(expired)).toString('base64url')}.${s}`), null);
});

test('passwords are hashed with scrypt and verified', () => {
  const h = hashPassword('winter2026');
  assert.match(h, /^scrypt\$/); assert.ok(!h.includes('winter2026'));
  assert.equal(verifyPassword('winter2026', h), true); assert.equal(verifyPassword('wrong', h), false);
});

test('each match creates an Allocation (donation -> requirement) linked to its Delivery', () => {
  const db = fresh();
  const { deliveries } = D.autoMatch(db, u(db, 'SHL101'), hope(db).requirementId);
  assert.equal(db.allocations.filter((a) => a.requirementId === hope(db).requirementId).length, deliveries.length);
  const del = db.deliveries.find((d) => d.deliveryId === deliveries[0].deliveryId);
  const alloc = db.allocations.find((a) => a.allocationId === del.allocationId);
  assert.equal(alloc.status, 'ALLOCATED'); assert.equal(alloc.allocatedQuantity, del.quantity);
  D.claimDelivery(db, u(db, 'VOL101'), del.deliveryId);
  D.updateDelivery(db, u(db, 'VOL101'), del.deliveryId, { status: 'PICKED_UP' });
  assert.equal(alloc.status, 'IN_TRANSIT');
  D.updateDelivery(db, u(db, 'VOL101'), del.deliveryId, { status: 'DELIVERED' });
  D.verifyDelivery(db, u(db, 'SHL101'), del.deliveryId, del.token);
  assert.equal(alloc.status, 'COMPLETED');
  assert.equal(D.listAllocations(db, u(db, 'SHL101')).length >= deliveries.length, true);
  assert.throws(() => D.listAllocations(db, u(db, 'VOL101')), /visible to/);
});
