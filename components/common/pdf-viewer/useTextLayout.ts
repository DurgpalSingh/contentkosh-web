import { useMemo } from 'react';
import type { PageRef, TextLayout } from '@embedpdf/engine-core/runtime';
import { useCapability } from '@embedpdf/react/runtime';
import { DocumentHandleToken } from './engine';
import { useAsyncValue } from './useAsyncValue';

/** Where the characters of a page sit, read only while it is needed. */
export function useTextLayout(page: PageRef, needed: boolean): TextLayout | null {
  const documentHandle = useCapability(DocumentHandleToken);
  const load = useMemo(
    () => (needed ? async () => documentHandle.handle().page(page).text.layout() : null),
    [documentHandle, needed, page]
  );
  return useAsyncValue(load, 'Failed to read PDF page layout:');
}
