export function hasClaimFormDeadlinePassed(
  closesAt?: string | null,
  now = Date.now(),
) {
  if (!closesAt) return false;
  const deadline = Date.parse(closesAt);
  return !Number.isFinite(deadline) || deadline <= now;
}

export function isClaimFormAcceptingOrders(
  enabled: boolean,
  closesAt?: string | null,
  now = Date.now(),
) {
  return enabled && !hasClaimFormDeadlinePassed(closesAt, now);
}
