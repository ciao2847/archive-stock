// Session recovery can emit SIGNED_IN or TOKEN_REFRESHED before INITIAL_SESSION.
export function shouldClearInventoryPreference(
  previousUserId: string | null | undefined,
  nextUserId: string | null,
) {
  return nextUserId === null ||
    (previousUserId !== undefined && previousUserId !== nextUserId);
}
