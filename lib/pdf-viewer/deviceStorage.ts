/**
 * What the viewer keeps on this device. Storage can be full, blocked (private
 * browsing) or hold something unreadable, so failures are logged and ignored.
 */

export function deviceKey(...parts: Array<string | number | undefined>): string {
  return ['pdf-viewer', ...parts.map((part) => part ?? 0)].join(':');
}

export function readStored<T>(key: string | null): T | null {
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch (error) {
    console.warn(`Could not read ${key} from this device:`, error);
    return null;
  }
}

/** Passing null removes the entry. */
export function writeStored(key: string | null, value: unknown): void {
  if (!key) return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Could not keep ${key} on this device:`, error);
  }
}
