import { useMemo, useRef } from 'react';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { DocumentHandleToken } from './engine';
import { useAsyncValue } from './useAsyncValue';

const PAGES_TO_CHECK = 5;

/** True when the opening pages hold no text at all, as with scanned or photographed pages. */
export function useIsScannedPdf(): boolean {
  const documentHandle = useCapability(DocumentHandleToken);
  const pageList = usePageList();
  const pageListRef = useRef(pageList);
  pageListRef.current = pageList;
  const hasPages = pageList.length > 0;

  const load = useMemo(
    () => (hasPages
      ? async () => {
          const snapshots = await Promise.all(
            pageListRef.current.slice(0, PAGES_TO_CHECK).map((page) => documentHandle.handle().page(page.ref).text.get())
          );
          return snapshots.every((snapshot) => snapshot.charCount === 0);
        }
      : null),
    [documentHandle, hasPages]
  );

  return useAsyncValue(load, 'Failed to check whether the PDF has text:') ?? false;
}
