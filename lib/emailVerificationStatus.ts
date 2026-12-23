const VERIFIED_EMAIL_PREFIX = 'contentkosh:verified-email:';
const PENDING_VERIFICATION_KEY = 'contentkosh:pending-verification-email';
const VERIFIED_MARKER_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function getVerifiedEmailMarkerKey(email: string): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizedEmail));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${VERIFIED_EMAIL_PREFIX}${hash}`;
}

export async function rememberPendingEmailVerification(email: string): Promise<void> {
  if (!email.trim()) return;
  const key = await getVerifiedEmailMarkerKey(email);
  window.localStorage.setItem(PENDING_VERIFICATION_KEY, key);
}

export function markPendingEmailVerifiedLocally(): Promise<void> {
  return Promise.resolve().then(() => {
    const key = window.localStorage.getItem(PENDING_VERIFICATION_KEY);
    if (!key) return;
    window.localStorage.setItem(key, Date.now().toString());
    window.localStorage.removeItem(PENDING_VERIFICATION_KEY);
  });
}

export async function isEmailVerifiedLocally(email: string): Promise<boolean> {
  if (!email.trim()) return false;
  const key = await getVerifiedEmailMarkerKey(email);
  const storedValue = window.localStorage.getItem(key);
  if (storedValue === null) return false;

  const verifiedAt = Number(storedValue);
  if (!Number.isFinite(verifiedAt) || Date.now() - verifiedAt > VERIFIED_MARKER_TTL_MS) {
    window.localStorage.removeItem(key);
    return false;
  }
  return true;
}
