// Business logic. Every function takes an in-memory `db` snapshot, validates the caller's
// role, mutates the snapshot and returns the result. The local server persists the snapshot
// to JSON; the AWS handler loads it from DynamoDB and writes back only changed records with
// optimistic locking (see diff.js), so two people can never reserve the same stock.
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { resolveLocation, haversineKm } from './geo.js';
import { CONDITIONS, URGENCY, shortageOf, ineligibleReason, scoreMatch, rankDonations, planAllocation, urgencyScore } from './matching.js';

export const roles = ['COLLECTION_POINT', 'SHELTER', 'VOLUNTEER', 'ADMIN'];
// The three roles anyone may register as. ADMIN accounts are never self-registered.
export const SELF_REGISTER_ROLES = ['COLLECTION_POINT', 'SHELTER', 'VOLUNTEER'];
export const ITEM_TYPES = ['Blanket', 'Jacket', 'Sweater'];
export const DELIVERY_STATUSES = ['ASSIGNED', 'PICKED_UP', 'DELIVERED', 'VERIFIED'];
const MAX_QTY = 10000;
const MAX_PHOTO_CHARS = 1_500_000;

export function httpError(statusCode, message) {
  const e = new Error(message);
  e.statusCode = statusCode;
  return e;
}
const need_ = (cond, status, msg) => { if (!cond) throw httpError(status, msg); };
const requireRole = (user, allowed, msg) => need_(allowed.includes(user.role), 403, msg || 'You do not have permission for this action.');
const id = (prefix) => `${prefix}-${randomUUID().slice(0, 8).toUpperCase()}`;
const clean = (s, max = 200) => String(s ?? '').trim().slice(0, max);
const iso = (d) => (d instanceof Date ? d : new Date(d)).toISOString();

function parseQty(value, label = 'Quantity') {
  const q = Number(value);
  need_(Number.isInteger(q) && q >= 1 && q <= MAX_QTY, 400, `${label} must be a whole number between 1 and ${MAX_QTY}.`);
  return q;
}
function parseDate(value, label) {
  const t = new Date(value);
  need_(value && Number.isFinite(t.getTime()), 400, `${label} is not a valid date.`);
  return t;
}
function checkPhoto(photo, user) {
  if (!photo) return null;
  if (typeof photo === 'string' && photo.startsWith('data:image/')) {
    need_(photo.length <= MAX_PHOTO_CHARS, 400, 'Photo is too large (keep it under about 1 MB).');
    return photo;
  }
  // `s3:<kind>/<userId>/<file>` keys are issued by POST /uploads/presign for this user only.
  if (typeof photo === 'string' && /^s3:(donation|proof)\/[^/]+\/[\w.-]+$/.test(photo)) {
    need_(photo.split('/')[1] === user.userId, 403, 'That photo upload belongs to another user.');
    return photo;
  }
  throw httpError(400, 'Photo must be an image upload.');
}

// ---------- notifications ----------
function notify(db, userIds, title, message) {
  db.notifications ||= [];
  const now = new Date().toISOString();
  for (const userId of new Set(userIds.filter(Boolean))) {
    db.notifications.unshift({ notificationId: id('NTF'), userId, title, message, read: false, createdAt: now });
  }
}
const nearestVolunteers = (db, point, limit = 10) =>
  db.users
    .filter((u) => u.role === 'VOLUNTEER' && u.active !== false)
    .map((u) => ({ u, km: u.lat != null ? haversineKm(point, u) : 9999 }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((x) => x.u.userId);

// ---------- derived statuses ----------
export function donationStatus(d) {
  if (d.availableQuantity > 0) return 'AVAILABLE';
  if (d.deliveredQuantity >= d.quantity) return 'DELIVERED';
  return d.pickedUpQuantity > 0 ? 'PICKED_UP' : 'RESERVED';
}
export function needStatus(n) {
  if ((n.currentStock || 0) + (n.quantityVerified || 0) >= n.quantity) return 'FULFILLED';
  return (n.quantityAllocated || 0) > 0 ? 'PARTIALLY_FULFILLED' : 'OPEN';
}
const refreshDonation = (d) => { d.status = donationStatus(d); };
const refreshNeed = (n) => { n.shortage = shortageOf(n); n.urgencyScore = urgencyScore(n); n.status = needStatus(n); };

// ---------- creating records ----------
export function createDonation(db, user, input) {
  requireRole(user, ['COLLECTION_POINT'], 'Only donors can list donations.');
  need_(ITEM_TYPES.includes(input.itemType), 400, 'Choose Blanket, Jacket or Sweater.');
  need_(CONDITIONS.includes(input.condition || 'Good'), 400, 'Condition must be New, Good or Usable.');
  const quantity = parseQty(input.quantity);
  const loc = resolveLocation(input);
  need_(loc, 400, 'Choose a pickup area (or send valid coordinates).');
  const address = clean(input.address);
  need_(address, 400, 'Enter a pickup address.');
  const availableFrom = input.availableFrom ? parseDate(input.availableFrom, 'Available-from time') : new Date();
  const availableUntil = input.availableUntil ? parseDate(input.availableUntil, 'Available-until time') : null;
  need_(!availableUntil || availableUntil > availableFrom, 400, 'Available-until must be after available-from.');
  const item = {
    donationId: id('DON'), collectionPointId: user.userId, collectionPointName: user.name,
    itemType: input.itemType, condition: input.condition || 'Good',
    quantity: quantity, availableQuantity: quantity, reservedQuantity: 0, pickedUpQuantity: 0, deliveredQuantity: 0,
    area: loc.area, lat: loc.lat, lng: loc.lng, address,
    availableFrom: iso(availableFrom), availableUntil: availableUntil ? iso(availableUntil) : null,
    photoUrl: checkPhoto(input.photoUrl, user), status: 'AVAILABLE', createdAt: new Date().toISOString()
  };
  db.donations.unshift(item);
  return item;
}

export function createRequirement(db, user, input) {
  requireRole(user, ['SHELTER'], 'Only NGOs / shelters can post requirements.');
  need_(user.verified, 403, 'Your organisation is awaiting admin verification before it can post requirements.');
  need_(ITEM_TYPES.includes(input.itemType), 400, 'Choose Blanket, Jacket or Sweater.');
  const quantity = parseQty(input.quantity, 'Quantity required');
  const currentStock = Number(input.currentStock ?? 0);
  need_(Number.isInteger(currentStock) && currentStock >= 0 && currentStock <= MAX_QTY, 400, 'Current stock must be zero or a positive whole number.');
  need_(Object.hasOwn(URGENCY, input.urgency || 'Normal'), 400, 'Urgency must be Critical, High or Normal.');
  const requiredBy = parseDate(input.requiredBy, 'Required date');
  need_(requiredBy > new Date(), 400, 'Required date must be in the future.');
  const conditions = Array.isArray(input.acceptableConditions) && input.acceptableConditions.length ? input.acceptableConditions : CONDITIONS;
  need_(conditions.every((c) => CONDITIONS.includes(c)), 400, 'Unknown condition in acceptable conditions.');
  const loc = resolveLocation(input.area || input.lat !== undefined ? input : { area: user.area, lat: user.lat, lng: user.lng });
  need_(loc, 400, 'Choose a delivery area (or send valid coordinates).');
  const address = clean(input.address || user.address);
  need_(address, 400, 'Enter a delivery address.');
  const item = {
    requirementId: id('NEED'), shelterId: user.userId, shelterName: user.name, itemType: input.itemType,
    quantity, currentStock, quantityAllocated: 0, quantityVerified: 0,
    urgency: input.urgency || 'Normal', acceptableConditions: conditions, requiredBy: iso(requiredBy),
    area: loc.area, lat: loc.lat, lng: loc.lng, address, status: 'OPEN', createdAt: new Date().toISOString()
  };
  refreshNeed(item);
  db.requirements.unshift(item);
  return item;
}

export function updateRequirementStock(db, user, requirementId, input) {
  const n = db.requirements.find((x) => x.requirementId === requirementId);
  need_(n, 404, 'Requirement not found.');
  need_(user.role === 'ADMIN' || (user.role === 'SHELTER' && n.shelterId === user.userId), 403, 'You can only update your own inventory.');
  const stock = Number(input.currentStock);
  need_(Number.isInteger(stock) && stock >= 0 && stock <= MAX_QTY, 400, 'Current stock must be zero or a positive whole number.');
  n.currentStock = stock;
  refreshNeed(n);
  return n;
}

// ---------- views (privacy) ----------
const publicNeed = (n) => ({
  requirementId: n.requirementId, shelterName: n.shelterName, itemType: n.itemType, quantity: n.quantity, urgency: n.urgency,
  shortage: shortageOf(n), requiredBy: n.requiredBy, area: n.area, status: n.status, urgencyScore: n.urgencyScore
});

export function listDonations(db, user) {
  requireRole(user, ['COLLECTION_POINT', 'ADMIN'], 'Donation listings are private to donors and admins.');
  const items = user.role === 'ADMIN' ? db.donations : db.donations.filter((d) => d.collectionPointId === user.userId);
  return items.map((d) => ({ ...d, status: donationStatus(d) }));
}
export function listRequirements(db, user) {
  const all = db.requirements.map((n) => ({ ...n, shortage: shortageOf(n), urgencyScore: urgencyScore(n), status: needStatus(n) }));
  if (user.role === 'ADMIN') return all;
  if (user.role === 'SHELTER') return all.filter((n) => n.shelterId === user.userId);
  return all.filter((n) => n.status !== 'FULFILLED' && n.shortage > 0).map(publicNeed).sort((a, b) => b.urgencyScore - a.urgencyScore);
}

function viewDelivery(d, user) {
  const base = { ...d };
  const pickupPrivate = ['pickupAddress', 'pickupLat', 'pickupLng'];
  const dropPrivate = ['dropAddress', 'dropLat', 'dropLng'];
  delete base.declinedBy;
  if (user.role === 'ADMIN') return base;
  delete base.token; // only the assigned volunteer (below) ever sees the handover token
  if (user.role === 'VOLUNTEER') {
    if (d.volunteerId === user.userId) { base.token = d.token; return base; }
    [...pickupPrivate, ...dropPrivate].forEach((k) => delete base[k]);
    return base;
  }
  if (user.role === 'COLLECTION_POINT') dropPrivate.forEach((k) => delete base[k]);
  if (user.role === 'SHELTER') pickupPrivate.forEach((k) => delete base[k]);
  return base;
}

export function listDeliveries(db, user) {
  let items;
  if (user.role === 'ADMIN') items = db.deliveries;
  else if (user.role === 'COLLECTION_POINT') items = db.deliveries.filter((d) => d.collectionPointId === user.userId);
  else if (user.role === 'SHELTER') items = db.deliveries.filter((d) => d.shelterId === user.userId);
  else items = db.deliveries.filter((d) => d.volunteerId === user.userId || (!d.volunteerId && d.status === 'ASSIGNED' && !(d.declinedBy || []).includes(user.userId)));
  return items.map((d) => {
    const v = viewDelivery(d, user);
    if (user.role === 'VOLUNTEER' && user.lat != null) v.distanceFromYouKm = haversineKm(user, { lat: d.pickupLat, lng: d.pickupLng });
    return v;
  }).sort((a, b) => (a.distanceFromYouKm ?? 0) - (b.distanceFromYouKm ?? 0) || b.createdAt.localeCompare(a.createdAt));
}

// ---------- matching ----------
const open = (db) => db.requirements.filter((n) => shortageOf(n) > 0 && new Date(n.requiredBy) > new Date());

function ownedNeed(db, user, requirementId) {
  requireRole(user, ['SHELTER', 'ADMIN'], 'Only NGOs or admins can run matching.');
  const n = db.requirements.find((x) => x.requirementId === requirementId);
  need_(n, 404, 'Requirement not found.');
  need_(user.role === 'ADMIN' || n.shelterId === user.userId, 403, 'You can only match your own requirements.');
  return n;
}
function withDonor(db, line, forNgo = true) {
  const d = db.donations.find((x) => x.donationId === line.donationId);
  return { ...line, collectionPointName: d.collectionPointName, area: d.area, itemType: d.itemType, condition: d.condition, available: d.availableQuantity, photoUrl: d.photoUrl, ...(forNgo ? {} : {}) };
}

export function previewMatch(db, user, requirementId) {
  const n = ownedNeed(db, user, requirementId);
  const plan = planAllocation(n, db.donations);
  return { need: { ...n, shortage: shortageOf(n), urgencyScore: urgencyScore(n) }, ...plan, lines: plan.lines.map((l) => withDonor(db, l)) };
}

export function matchesFor(db, user) {
  if (user.role === 'SHELTER' || user.role === 'ADMIN') {
    const needs = open(db).filter((n) => user.role === 'ADMIN' || n.shelterId === user.userId)
      .sort((a, b) => urgencyScore(b) - urgencyScore(a));
    return needs.map((n) => {
      const plan = planAllocation(n, db.donations);
      return { need: { ...n, shortage: shortageOf(n), urgencyScore: urgencyScore(n) }, ...plan, lines: plan.lines.map((l) => withDonor(db, l)) };
    });
  }
  if (user.role === 'COLLECTION_POINT') {
    return db.donations.filter((d) => d.collectionPointId === user.userId && d.availableQuantity > 0).map((d) => ({
      donation: { donationId: d.donationId, itemType: d.itemType, availableQuantity: d.availableQuantity, area: d.area },
      options: open(db)
        .filter((n) => ineligibleReason(n, d) === null)
        .map((n) => ({ ...scoreMatch(n, d), requirementId: n.requirementId, shelterName: n.shelterName, area: n.area, urgency: n.urgency, shortage: shortageOf(n) }))
        .sort((a, b) => b.score - a.score).slice(0, 3)
    }));
  }
  return [];
}

function applyLine(db, n, d, quantity, meta = {}) {
  need_(quantity >= 1, 400, 'Quantity must be at least 1.');
  need_(ineligibleReason(n, d) === null || n.itemType === d.itemType, 400, 'This donation cannot be used for this requirement.');
  need_(d.itemType === n.itemType, 400, 'Item types do not match.');
  need_(d.availableQuantity >= quantity, 409, 'Not enough unreserved quantity. Refresh and try again.');
  need_(shortageOf(n) >= quantity, 409, 'That requirement has already been covered by another allocation.');
  d.availableQuantity -= quantity; d.reservedQuantity += quantity; refreshDonation(d);
  n.quantityAllocated = (n.quantityAllocated || 0) + quantity; refreshNeed(n);
  const delivery = {
    deliveryId: id('DEL'), donationId: d.donationId, requirementId: n.requirementId, itemType: n.itemType, quantity,
    collectionPointId: d.collectionPointId, collectionPointName: d.collectionPointName, shelterId: n.shelterId, shelterName: n.shelterName,
    pickupArea: d.area, pickupAddress: d.address, pickupLat: d.lat, pickupLng: d.lng,
    dropArea: n.area, dropAddress: n.address, dropLat: n.lat, dropLng: n.lng,
    distanceKm: haversineKm(d, n), matchScore: meta.score ?? null, status: 'ASSIGNED',
    token: `BR-${randomBytes(2).toString('hex').toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
    declinedBy: [], createdAt: new Date().toISOString()
  };
  // Allocation = the matching decision (donation -> requirement); Delivery = the physical run for it.
  const allocation = {
    allocationId: id('ALC'), donationId: d.donationId, requirementId: n.requirementId, collectionPointId: d.collectionPointId, shelterId: n.shelterId,
    allocatedQuantity: quantity, score: meta.score ?? null, distanceKm: delivery.distanceKm, status: 'ALLOCATED', createdAt: delivery.createdAt
  };
  delivery.allocationId = allocation.allocationId;
  (db.allocations ||= []).unshift(allocation);
  db.deliveries.unshift(delivery);
  notify(db, [d.collectionPointId], 'Your donation was matched', `${quantity} ${d.itemType.toLowerCase()}(s) will go to ${n.shelterName} (${n.area}).`);
  notify(db, [n.shelterId], 'Supplies matched', `${quantity} ${n.itemType.toLowerCase()}(s) from ${d.collectionPointName} (${d.area}) are being arranged.`);
  return delivery;
}
const notifyVolunteers = (db, deliveries) => {
  if (!deliveries.length) return;
  const total = deliveries.reduce((s, x) => s + x.quantity, 0);
  notify(db, nearestVolunteers(db, { lat: deliveries[0].pickupLat, lng: deliveries[0].pickupLng }),
    'New delivery runs available', `${deliveries.length} pickup(s), ${total} item(s) heading to ${deliveries[0].dropArea}.`);
};

/** Manual allocation of one donation to one requirement. */
export function allocate(db, user, input) {
  const n = ownedNeed(db, user, input.requirementId);
  const d = db.donations.find((x) => x.donationId === input.donationId);
  need_(d, 404, 'Donation not found.');
  const delivery = applyLine(db, n, d, parseQty(input.quantity), scoreMatch(n, d));
  notifyVolunteers(db, [delivery]);
  return delivery;
}

/** Accept the engine's plan for a requirement: creates one delivery per chosen donor. */
export function autoMatch(db, user, requirementId) {
  const n = ownedNeed(db, user, requirementId);
  need_(shortageOf(n) > 0, 409, 'This requirement has no remaining shortage.');
  const plan = planAllocation(n, db.donations);
  need_(plan.lines.length, 409, 'No eligible donations were found for this requirement yet.');
  const deliveries = plan.lines.map((l) =>
    applyLine(db, n, db.donations.find((d) => d.donationId === l.donationId), l.quantity, l));
  notifyVolunteers(db, deliveries);
  return { requirementId: n.requirementId, allocated: plan.allocated, stillShort: plan.stillShort, deliveries };
}

/** Admin: run the engine over every open requirement, most urgent first. */
export function autoAllocateAll(db, user) {
  requireRole(user, ['ADMIN'], 'Only admins can run platform-wide allocation.');
  const results = [];
  for (const n of [...open(db)].sort((a, b) => urgencyScore(b) - urgencyScore(a))) {
    const plan = planAllocation(n, db.donations);
    if (!plan.lines.length) continue;
    const deliveries = plan.lines.map((l) => applyLine(db, n, db.donations.find((d) => d.donationId === l.donationId), l.quantity, l));
    notifyVolunteers(db, deliveries);
    results.push({ requirementId: n.requirementId, shelterName: n.shelterName, allocated: plan.allocated, stillShort: plan.stillShort });
  }
  return { results };
}

// ---------- volunteers ----------
export function claimDelivery(db, user, deliveryId) {
  requireRole(user, ['VOLUNTEER'], 'Only volunteers can accept deliveries.');
  const d = db.deliveries.find((x) => x.deliveryId === deliveryId);
  need_(d, 404, 'Delivery not found.');
  need_(!d.volunteerId, 409, 'This delivery has already been claimed.');
  need_(d.status === 'ASSIGNED', 409, 'This delivery is no longer available.');
  d.volunteerId = user.userId; d.volunteerName = user.name; d.claimedAt = new Date().toISOString();
  notify(db, [d.collectionPointId, d.shelterId], 'Volunteer assigned', `${user.name} will collect ${d.quantity} ${d.itemType.toLowerCase()}(s).`);
  return viewDelivery(d, user);
}
export function declineDelivery(db, user, deliveryId) {
  requireRole(user, ['VOLUNTEER'], 'Only volunteers can reject deliveries.');
  const d = db.deliveries.find((x) => x.deliveryId === deliveryId);
  need_(d, 404, 'Delivery not found.');
  need_(!d.volunteerId, 409, 'You already accepted this delivery. Ask an admin to reassign it.');
  d.declinedBy = [...new Set([...(d.declinedBy || []), user.userId])];
  return { deliveryId, declined: true };
}

export function updateDelivery(db, user, deliveryId, input) {
  requireRole(user, ['VOLUNTEER'], 'Only the assigned volunteer can update delivery progress.');
  const d = db.deliveries.find((x) => x.deliveryId === deliveryId);
  need_(d, 404, 'Delivery not found.');
  need_(d.volunteerId === user.userId, 403, 'You can only update your own deliveries.');
  const next = { ASSIGNED: 'PICKED_UP', PICKED_UP: 'DELIVERED' }[d.status];
  need_(next && input.status === next, 400, `Invalid status change. The next step is ${next || 'none (already delivered)'}.`);
  const donation = db.donations.find((x) => x.donationId === d.donationId);
  const need = db.requirements.find((x) => x.requirementId === d.requirementId);
  const now = new Date().toISOString();
  if (next === 'PICKED_UP') {
    d.pickedUpAt = now;
    setAllocationStatus(db, d, 'IN_TRANSIT');
    donation.pickedUpQuantity = (donation.pickedUpQuantity || 0) + d.quantity;
    notify(db, [d.collectionPointId, d.shelterId], 'Items picked up', `${user.name} collected ${d.quantity} ${d.itemType.toLowerCase()}(s) from ${d.pickupArea}.`);
  } else {
    d.deliveredAt = now;
    d.proofPhotoUrl = checkPhoto(input.proofPhoto, user);
    donation.reservedQuantity = Math.max(0, donation.reservedQuantity - d.quantity);
    donation.pickedUpQuantity = Math.max(0, (donation.pickedUpQuantity || 0) - d.quantity);
    donation.deliveredQuantity += d.quantity;
    notify(db, [d.shelterId], 'Delivery arrived', `${d.quantity} ${d.itemType.toLowerCase()}(s) delivered. Please confirm receipt with the volunteer's code.`);
  }
  d.status = next; d.updatedAt = now;
  refreshDonation(donation); if (need) refreshNeed(need);
  return viewDelivery(d, user);
}

/** NGO confirms receipt by entering the handover code held by the volunteer. */
export function verifyDelivery(db, user, deliveryId, tokenInput) {
  requireRole(user, ['SHELTER'], 'Only the receiving NGO can confirm receipt.');
  const d = db.deliveries.find((x) => x.deliveryId === deliveryId);
  need_(d, 404, 'Delivery not found.');
  need_(d.shelterId === user.userId, 403, 'This delivery is for another organisation.');
  need_(d.status === 'DELIVERED', 409, d.status === 'VERIFIED' ? 'This delivery is already confirmed.' : 'The volunteer has not marked this delivery as delivered yet.');
  const given = Buffer.from(clean(tokenInput, 40).toUpperCase()), actual = Buffer.from(d.token);
  need_(given.length === actual.length && timingSafeEqual(given, actual), 400, 'That confirmation code does not match.');
  const now = new Date().toISOString();
  d.status = 'VERIFIED'; d.verifiedAt = now; d.updatedAt = now;
  setAllocationStatus(db, d, 'COMPLETED');
  const need = db.requirements.find((x) => x.requirementId === d.requirementId);
  if (need) { need.quantityVerified = (need.quantityVerified || 0) + d.quantity; refreshNeed(need); }
  notify(db, [d.collectionPointId, d.volunteerId], 'Delivery verified', `${d.shelterName} confirmed receipt of ${d.quantity} ${d.itemType.toLowerCase()}(s). Thank you!`);
  return viewDelivery(d, user);
}

const setAllocationStatus = (db, delivery, status) => {
  const a = (db.allocations || []).find((x) => x.allocationId === delivery.allocationId);
  if (a) a.status = status;
};
export function listAllocations(db, user) {
  const all = db.allocations || [];
  if (user.role === 'ADMIN') return all;
  if (user.role === 'SHELTER') return all.filter((a) => a.shelterId === user.userId);
  if (user.role === 'COLLECTION_POINT') return all.filter((a) => a.collectionPointId === user.userId);
  throw httpError(403, 'Allocations are visible to donors, shelters and admins.');
}

// ---------- accounts & profile ----------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const sanitizeUser = (u) => { const { passwordHash, ...rest } = u; return rest; };

/** Creates a profile row. Password hashing / Cognito sign-up happen outside the domain layer. */
export function registerUser(db, input) {
  const email = clean(input.email, 120).toLowerCase();
  need_(EMAIL.test(email), 400, 'Enter a valid email address.');
  need_(SELF_REGISTER_ROLES.includes(input.role), 400, 'Choose Donor, NGO or Volunteer.');
  const name = clean(input.name, 80);
  need_(name.length >= 2, 400, 'Enter your name or organisation name.');
  const loc = resolveLocation({ area: input.area });
  need_(loc, 400, 'Choose your area.');
  need_(!db.users.some((u) => u.email.toLowerCase() === email), 409, 'An account with this email already exists.');
  const user = {
    userId: id(input.role === 'SHELTER' ? 'SHL' : input.role === 'VOLUNTEER' ? 'VOL' : 'CP'), name, email, role: input.role,
    phone: clean(input.phone, 20), area: loc.area, lat: loc.lat, lng: loc.lng, address: clean(input.address) || `${loc.area}, Bengaluru`,
    active: true, ...(input.role === 'SHELTER' ? { verified: false } : {}), createdAt: new Date().toISOString()
  };
  db.users.push(user);
  return user;
}

export function updateProfile(db, user, input) {
  const u = db.users.find((x) => x.userId === user.userId);
  need_(u, 404, 'Profile not found.');
  if (input.name !== undefined) { need_(clean(input.name, 80).length >= 2, 400, 'Name is too short.'); u.name = clean(input.name, 80); }
  if (input.phone !== undefined) u.phone = clean(input.phone, 20);
  if (input.address !== undefined) { need_(clean(input.address), 400, 'Address cannot be empty.'); u.address = clean(input.address); }
  if (input.area !== undefined) { const loc = resolveLocation({ area: input.area }); need_(loc, 400, 'Choose a valid area.'); u.area = loc.area; u.lat = loc.lat; u.lng = loc.lng; }
  return sanitizeUser(u); // role, email and verified status can never be changed here
}

// ---------- admin ----------
export function adminUsers(db, user) {
  requireRole(user, ['ADMIN']);
  return db.users.map(({ userId, name, email, role, area, verified, active, createdAt }) => ({ userId, name, email, role, area, verified: !!verified, active: active !== false, createdAt }));
}
export function setNgoVerified(db, user, shelterId, verified) {
  requireRole(user, ['ADMIN'], 'Only admins can verify NGOs.');
  const u = db.users.find((x) => x.userId === shelterId && x.role === 'SHELTER');
  need_(u, 404, 'NGO not found.');
  u.verified = !!verified;
  notify(db, [u.userId], verified ? 'Organisation verified' : 'Verification removed', verified ? 'You can now post supply requirements.' : 'Contact the admin team for details.');
  return { userId: u.userId, verified: u.verified };
}

// ---------- dashboards ----------
const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
export function publicStats(db) {
  return {
    itemsDonated: sum(db.donations, 'quantity'),
    itemsDelivered: sum(db.donations, 'deliveredQuantity'),
    ngosVerified: db.users.filter((u) => u.role === 'SHELTER' && u.verified).length,
    volunteers: db.users.filter((u) => u.role === 'VOLUNTEER').length
  };
}
export function statsFor(db, user) {
  if (user.role === 'COLLECTION_POINT') {
    const own = db.donations.filter((d) => d.collectionPointId === user.userId);
    return { totalItems: sum(own, 'quantity'), available: sum(own, 'availableQuantity'), reserved: sum(own, 'reservedQuantity'), delivered: sum(own, 'deliveredQuantity') };
  }
  if (user.role === 'SHELTER') {
    const own = db.requirements.filter((n) => n.shelterId === user.userId);
    const runs = db.deliveries.filter((d) => d.shelterId === user.userId);
    return { requested: sum(own, 'quantity'), allocated: sum(own, 'quantityAllocated'), received: sum(own, 'quantityVerified'),
      shortage: own.reduce((s, n) => s + shortageOf(n), 0), incoming: runs.filter((d) => d.status !== 'VERIFIED').reduce((s, d) => s + d.quantity, 0), awaitingConfirmation: runs.filter((d) => d.status === 'DELIVERED').length };
  }
  if (user.role === 'VOLUNTEER') {
    const mine = db.deliveries.filter((d) => d.volunteerId === user.userId);
    return { availableRuns: db.deliveries.filter((d) => !d.volunteerId && d.status === 'ASSIGNED' && !(d.declinedBy || []).includes(user.userId)).length,
      assigned: mine.filter((d) => d.status === 'ASSIGNED').length, active: mine.filter((d) => d.status === 'PICKED_UP').length,
      completed: mine.filter((d) => ['DELIVERED', 'VERIFIED'].includes(d.status)).length };
  }
  const needs = db.requirements;
  return {
    totalDonations: sum(db.donations, 'quantity'), availableNow: sum(db.donations, 'availableQuantity'),
    pendingRequests: needs.filter((n) => needStatus(n) !== 'FULFILLED').length, openShortage: needs.reduce((s, n) => s + shortageOf(n), 0),
    completedDeliveries: db.deliveries.filter((d) => ['DELIVERED', 'VERIFIED'].includes(d.status)).length,
    verifiedDeliveries: db.deliveries.filter((d) => d.status === 'VERIFIED').length,
    activeDeliveries: db.deliveries.filter((d) => ['ASSIGNED', 'PICKED_UP'].includes(d.status)).length,
    unverifiedNgos: db.users.filter((u) => u.role === 'SHELTER' && !u.verified).length,
    activeVolunteers: new Set(db.deliveries.filter((d) => d.volunteerId && d.status !== 'VERIFIED').map((d) => d.volunteerId)).size,
    volunteers: db.users.filter((u) => u.role === 'VOLUNTEER').length
  };
}

/** Winter Need Heatmap data: aggregated shortage vs. supply per area (no private details). */
export function heatmap(db) {
  const areas = new Map();
  const slot = (area, lat, lng) => areas.get(area) || (areas.set(area, { area, lat, lng, shortage: 0, requests: 0, critical: 0, supply: 0 }), areas.get(area));
  for (const n of open(db)) {
    const a = slot(n.area, n.lat, n.lng);
    a.shortage += shortageOf(n); a.requests += 1; if (n.urgency === 'Critical') a.critical += 1;
  }
  for (const d of db.donations) if (d.availableQuantity > 0) slot(d.area, d.lat, d.lng).supply += d.availableQuantity;
  return [...areas.values()].sort((a, b) => b.shortage - a.shortage);
}

export function activityFor(db, user) {
  const mine = db.notifications?.filter((n) => n.userId === user.userId) || [];
  if (user.role !== 'ADMIN') return mine.slice(0, 6).map((n) => ({ title: n.title, description: n.message, createdAt: n.createdAt }));
  return [
    ...db.deliveries.map((d) => ({ title: `Delivery ${d.status.toLowerCase().replace('_', ' ')}`, description: `${d.quantity} ${d.itemType.toLowerCase()}(s) · ${d.pickupArea} → ${d.shelterName}`, createdAt: d.updatedAt || d.createdAt })),
    ...db.donations.map((d) => ({ title: 'Donation listed', description: `${d.quantity} ${d.itemType.toLowerCase()}(s) · ${d.collectionPointName}`, createdAt: d.createdAt }))
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
}
export const notificationsFor = (db, user) => (db.notifications || []).filter((n) => n.userId === user.userId).slice(0, 30);
export function markNotificationsRead(db, user) {
  for (const n of db.notifications || []) if (n.userId === user.userId) n.read = true;
  return { ok: true };
}
