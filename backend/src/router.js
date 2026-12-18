// One router shared by the local server and the AWS Lambda handler, so both modes behave identically.
import * as D from './domain.js';

function match(pattern, path) {
  const a = pattern.split('/'), b = path.split('/');
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

const ROUTES = [
  ['GET', '/me', ({ user }) => ({ user: D.sanitizeUser(user) })],
  ['PATCH', '/me', ({ db, user, body }) => [200, { user: D.updateProfile(db, user, body) }, true]],
  ['GET', '/allocations', ({ db, user }) => ({ items: D.listAllocations(db, user) })],
  ['GET', '/donations', ({ db, user }) => ({ items: D.listDonations(db, user) })],
  ['POST', '/donations', ({ db, user, body }) => [201, { item: D.createDonation(db, user, body) }, true]],
  ['GET', '/requirements', ({ db, user }) => ({ items: D.listRequirements(db, user) })],
  ['POST', '/requirements', ({ db, user, body }) => [201, { item: D.createRequirement(db, user, body) }, true]],
  ['PATCH', '/requirements/:id/stock', ({ db, user, body, p }) => [200, { item: D.updateRequirementStock(db, user, p.id, body) }, true]],
  ['GET', '/requirements/:id/match-preview', ({ db, user, p }) => D.previewMatch(db, user, p.id)],
  ['POST', '/requirements/:id/auto-match', ({ db, user, p }) => [201, D.autoMatch(db, user, p.id), true]],
  ['GET', '/matches', ({ db, user }) => ({ items: D.matchesFor(db, user) })],
  ['POST', '/matches/allocate', ({ db, user, body }) => [201, { item: D.allocate(db, user, body) }, true]],
  ['GET', '/deliveries', ({ db, user }) => ({ items: D.listDeliveries(db, user) })],
  ['POST', '/deliveries/:id/claim', ({ db, user, p }) => [200, { item: D.claimDelivery(db, user, p.id) }, true]],
  ['POST', '/deliveries/:id/decline', ({ db, user, p }) => [200, D.declineDelivery(db, user, p.id), true]],
  ['PATCH', '/deliveries/:id/status', ({ db, user, body, p }) => [200, { item: D.updateDelivery(db, user, p.id, body) }, true]],
  ['POST', '/deliveries/:id/verify', ({ db, user, body, p }) => [200, { item: D.verifyDelivery(db, user, p.id, body.token) }, true]],
  ['GET', '/dashboard/stats', ({ db, user }) => ({ stats: D.statsFor(db, user) })],
  ['GET', '/dashboard/activity', ({ db, user }) => ({ items: D.activityFor(db, user) })],
  ['GET', '/heatmap', ({ db }) => ({ items: D.heatmap(db) })],
  ['GET', '/notifications', ({ db, user }) => ({ items: D.notificationsFor(db, user) })],
  ['POST', '/notifications/read', ({ db, user }) => [200, D.markNotificationsRead(db, user), true]],
  ['GET', '/admin/users', ({ db, user }) => ({ items: D.adminUsers(db, user) })],
  ['POST', '/admin/ngos/:id/verify', ({ db, user, body, p }) => [200, D.setNgoVerified(db, user, p.id, body.verified !== false), true]],
  ['POST', '/admin/auto-allocate', ({ db, user }) => [201, D.autoAllocateAll(db, user), true]]
];

/** Returns { status, body, mutated }. Throws httpError for 4xx. */
export function route(db, user, method, path, body = {}) {
  for (const [m, pattern, fn] of ROUTES) {
    if (m !== method) continue;
    const p = match(pattern, path);
    if (!p) continue;
    const out = fn({ db, user, body, p });
    if (Array.isArray(out)) return { status: out[0], body: out[1], mutated: !!out[2] };
    return { status: 200, body: out, mutated: false };
  }
  throw D.httpError(404, 'API route not found.');
}
