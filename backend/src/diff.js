// Computes which records changed during a request, so the AWS handler can write back only those,
// each protected by an optimistic-lock `version` check. If two requests race for the same stock,
// the second one's conditional write fails and the user gets a clear "refresh and retry" message.
export const COLLECTIONS = {
  users: 'userId', donations: 'donationId', requirements: 'requirementId', allocations: 'allocationId', deliveries: 'deliveryId', notifications: 'notificationId'
};

export function diffDb(before, after) {
  const writes = [];
  for (const [coll, key] of Object.entries(COLLECTIONS)) {
    const old = new Map((before[coll] || []).map((x) => [x[key], x]));
    for (const item of after[coll] || []) {
      const prev = old.get(item[key]);
      if (!prev) writes.push({ coll, key, item: { ...item, version: 1 }, expected: null });
      else if (JSON.stringify(prev) !== JSON.stringify(item)) {
        writes.push({ coll, key, item: { ...item, version: (prev.version || 0) + 1 }, expected: prev.version || 0 });
      }
    }
  }
  return writes;
}
