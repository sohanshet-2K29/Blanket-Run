import test from 'node:test';
import assert from 'node:assert/strict';
import { planAllocation, rankDonations, ineligibleReason, shortageOf, urgencyScore, scoreMatch } from '../src/matching.js';
import { buildSeed } from '../src/seed.js';

const NOW = new Date('2026-12-17T08:00:00Z');
const seed = () => buildSeed(NOW);

test('Hope Shelter example: shortage 80, 85 offered, 80 matched, 5 left for someone else', () => {
  const db = seed();
  const hope = db.requirements.find((n) => n.shelterName === 'Hope Shelter');
  assert.equal(shortageOf(hope), 80);
  const plan = planAllocation(hope, db.donations, NOW);
  assert.equal(plan.allocated, 80);
  assert.equal(plan.stillShort, 0);
  assert.equal(plan.lines.reduce((s, l) => s + l.quantity, 0), 80);
  const offered = db.donations.filter((d) => d.itemType === 'Blanket').reduce((s, d) => s + d.availableQuantity, 0);
  assert.equal(offered, 85);
});

test('closer donors rank above far-away donors when everything else is equal', () => {
  const need = { requirementId: 'N', itemType: 'Blanket', quantity: 10, currentStock: 0, quantityAllocated: 0, urgency: 'High', requiredBy: '2026-12-25T00:00:00Z', lat: 12.93, lng: 77.62, acceptableConditions: ['Good'] };
  const mk = (id, lat, lng) => ({ donationId: id, itemType: 'Blanket', availableQuantity: 10, condition: 'Good', lat, lng, availableFrom: '2026-12-17T00:00:00Z' });
  const ranked = rankDonations(need, [mk('far', 13.1, 77.75), mk('near', 12.94, 77.63)], NOW);
  assert.deepEqual(ranked.map((r) => r.donationId), ['near', 'far']);
  assert.ok(ranked[0].score > ranked[1].score);
});

test('hard constraints: type, condition, deadline, reserved stock', () => {
  const need = { itemType: 'Blanket', quantity: 10, currentStock: 0, quantityAllocated: 0, urgency: 'Normal', requiredBy: '2026-12-20T00:00:00Z', acceptableConditions: ['New', 'Good'], lat: 12.9, lng: 77.6 };
  const base = { itemType: 'Blanket', availableQuantity: 5, condition: 'Good', lat: 12.9, lng: 77.6, availableFrom: '2026-12-17T00:00:00Z' };
  assert.equal(ineligibleReason(need, base, NOW), null);
  assert.match(ineligibleReason(need, { ...base, itemType: 'Jacket' }, NOW), /Item type/);
  assert.match(ineligibleReason(need, { ...base, condition: 'Usable' }, NOW), /Condition/);
  assert.match(ineligibleReason(need, { ...base, availableQuantity: 0 }, NOW), /unreserved/);
  assert.match(ineligibleReason(need, { ...base, availableFrom: '2026-12-22T00:00:00Z' }, NOW), /after the deadline/);
  assert.match(ineligibleReason({ ...need, requiredBy: '2026-12-01T00:00:00Z' }, base, NOW), /passed/);
});

test('score formula is 0.4D + 0.3Q + 0.2U + 0.1A', () => {
  const need = { quantity: 10, currentStock: 0, quantityAllocated: 0, urgency: 'Critical', requiredBy: '2026-12-30T00:00:00Z', lat: 12.9, lng: 77.6 };
  const d = { donationId: 'x', availableQuantity: 10, lat: 12.9, lng: 77.6, availableFrom: '2026-12-17T00:00:00Z' };
  const m = scoreMatch(need, d, NOW);
  assert.deepEqual(m.factors, { D: 100, Q: 100, U: 100, A: 100 });
  assert.equal(m.score, 100);
});

test('critical, large, imminent shortages get a higher urgency score', () => {
  const base = { quantity: 100, currentStock: 0, quantityAllocated: 0 };
  const urgent = urgencyScore({ ...base, urgency: 'Critical', requiredBy: '2026-12-18T08:00:00Z' }, NOW);
  const relaxed = urgencyScore({ ...base, urgency: 'Normal', requiredBy: '2027-01-10T08:00:00Z' }, NOW);
  assert.ok(urgent > relaxed + 30, `${urgent} vs ${relaxed}`);
});
