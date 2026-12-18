// Smart matching engine. Pure functions only (no database access) so it is easy to test.
//
//   Score = 0.4*D + 0.3*Q + 0.2*U + 0.1*A      (each factor normalised to 0..100)
//
//   D distance suitability  : 100 when the donor is at the NGO, 0 at MAX_KM or further
//   Q quantity suitability  : how much of the NGO's remaining shortage this donor can cover
//   U urgency               : Critical 100, High 70, Normal 40
//   A availability          : time slack between pickup availability and the NGO deadline (72h+ = 100)
//
// Hard constraints (a donation failing any of them is never matched):
//   item type, acceptable condition, quantity available, not already reserved,
//   donor available before the deadline, NGO still has a shortage.
import { haversineKm } from './geo.js';

export const WEIGHTS = { D: 0.4, Q: 0.3, U: 0.2, A: 0.1 };
export const URGENCY = { Critical: 100, High: 70, Normal: 40 };
export const MAX_KM = 25;
export const SLACK_FULL_SCORE_HOURS = 72;
export const CONDITIONS = ['New', 'Good', 'Usable'];
const HOUR = 3600 * 1000;
const clamp = (x, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x));

export const shortageOf = (need) =>
  Math.max(0, need.quantity - (need.currentStock || 0) - (need.quantityAllocated || 0));

/** Returns null when the donation is eligible, otherwise the reason it is not. */
export function ineligibleReason(need, donation, now = new Date()) {
  if (shortageOf(need) <= 0) return 'Requirement has no remaining shortage.';
  if (donation.itemType !== need.itemType) return 'Item type differs.';
  if (!(donation.availableQuantity > 0)) return 'No unreserved quantity left.';
  if (!(need.acceptableConditions || CONDITIONS).includes(donation.condition)) return 'Condition not accepted by the NGO.';
  const deadline = new Date(need.requiredBy).getTime();
  if (!Number.isFinite(deadline) || deadline < now.getTime()) return 'Required date has passed.';
  const from = new Date(donation.availableFrom || now).getTime();
  if (from > deadline) return 'Donor is only available after the deadline.';
  if (donation.availableUntil && new Date(donation.availableUntil).getTime() < now.getTime()) return 'Pickup window has closed.';
  return null;
}

export function scoreMatch(need, donation, now = new Date()) {
  const shortage = shortageOf(need);
  const distanceKm = haversineKm(need, donation);
  const D = 100 * clamp(1 - distanceKm / MAX_KM, 0, 1);
  const Q = 100 * clamp(Math.min(donation.availableQuantity, shortage) / shortage, 0, 1);
  const U = URGENCY[need.urgency] ?? URGENCY.Normal;
  const start = Math.max(now.getTime(), new Date(donation.availableFrom || now).getTime());
  const slackHours = (new Date(need.requiredBy).getTime() - start) / HOUR;
  const A = 100 * clamp(slackHours / SLACK_FULL_SCORE_HOURS, 0, 1);
  const score = WEIGHTS.D * D + WEIGHTS.Q * Q + WEIGHTS.U * U + WEIGHTS.A * A;
  return {
    donationId: donation.donationId,
    distanceKm,
    suggestedQuantity: Math.min(donation.availableQuantity, shortage),
    factors: { D: Math.round(D), Q: Math.round(Q), U: Math.round(U), A: Math.round(A) },
    score: Math.round(score * 10) / 10
  };
}

/** Eligible donations ranked best-first. */
export function rankDonations(need, donations, now = new Date()) {
  return donations
    .filter((d) => ineligibleReason(need, d, now) === null)
    .map((d) => scoreMatch(need, d, now))
    .sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
}

/**
 * Greedy allocation: walk the ranked donors best-first and take what is needed until the
 * shortage is covered. The last donor may be only partly used (e.g. 85 offered, 80 needed
 * -> the last donor keeps 5 for another request).
 */
export function planAllocation(need, donations, now = new Date()) {
  const shortage = shortageOf(need);
  let remaining = shortage;
  const lines = [];
  for (const m of rankDonations(need, donations, now)) {
    if (remaining <= 0) break;
    const quantity = Math.min(m.suggestedQuantity, remaining);
    lines.push({ ...m, quantity });
    remaining -= quantity;
  }
  const allocated = shortage - remaining;
  return { requirementId: need.requirementId, shortage, allocated, stillShort: remaining, lines };
}

/**
 * Smart urgency score (0..100) used to decide which requests get supplies first:
 * 50% stated urgency, 30% how large the shortage is relative to the requirement,
 * 20% time pressure (100 when due within 24h, 0 when 7+ days away).
 */
export function urgencyScore(need, now = new Date()) {
  const U = URGENCY[need.urgency] ?? URGENCY.Normal;
  const ratio = need.quantity > 0 ? shortageOf(need) / need.quantity : 0;
  const hoursLeft = (new Date(need.requiredBy).getTime() - now.getTime()) / HOUR;
  const time = 100 * clamp(1 - (hoursLeft - 24) / (7 * 24 - 24), 0, 1);
  return Math.round(0.5 * U + 0.3 * 100 * ratio + 0.2 * time);
}
