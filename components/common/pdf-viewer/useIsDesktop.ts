import { useSyncExternalStore } from 'react';
import { PDF_VIEWER_DESKTOP_QUERY } from '@/lib/pdf-viewer/viewerConfig';

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PDF_VIEWER_DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Only one sidebar may be mounted at a time, so the layout is chosen in code rather than CSS. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PDF_VIEWER_DESKTOP_QUERY).matches, () => true);
}
