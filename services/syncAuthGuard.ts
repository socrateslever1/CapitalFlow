type SyncSession = {
  access_token?: unknown;
  expires_at?: unknown;
  user?: { id?: unknown } | null;
} | null | undefined;

export const hasAuthenticatedSyncSession = (
  session: SyncSession,
  nowMs = Date.now(),
): boolean => {
  if (!session || typeof session.access_token !== 'string' || !session.access_token.trim()) return false;
  if (typeof session.user?.id !== 'string' || !session.user.id.trim()) return false;

  if (session.expires_at !== undefined && session.expires_at !== null) {
    const expiresAt = Number(session.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt * 1000 <= nowMs) return false;
  }

  return true;
};

type VerifiedUser = { id?: unknown } | null | undefined;
type UserLookup = (accessToken: string) => Promise<{
  data?: { user?: VerifiedUser } | null;
  error?: unknown;
}>;

export const verifyAuthenticatedSyncSession = async (
  session: SyncSession,
  lookupUser: UserLookup,
  expectedUserId?: string,
): Promise<boolean> => {
  if (!hasAuthenticatedSyncSession(session)) return false;
  if (expectedUserId && session!.user?.id !== expectedUserId) return false;
  try {
    const result = await lookupUser(session!.access_token as string);
    return !result.error && result.data?.user?.id === session!.user?.id;
  } catch {
    return false;
  }
};
