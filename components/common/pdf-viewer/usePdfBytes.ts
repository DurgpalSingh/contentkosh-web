import { useEffect, useRef, useState } from 'react';

type PdfBytesState = {
  bytes: Uint8Array | null;
  /** Download progress from 0 to 1, or null while the size is unknown. */
  progress: number | null;
};

const INITIAL_STATE: PdfBytesState = { bytes: null, progress: null };

async function readWithProgress(response: Response, onProgress: (progress: number) => void): Promise<Uint8Array> {
  const total = Number(response.headers.get('Content-Length'));
  if (!response.body || !total) return new Uint8Array(await response.arrayBuffer());

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(Math.min(1, received / total));
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Loads the PDF from a blob, or from a URL using the session cookies. */
export function usePdfBytes(blob: Blob | undefined, url: string | undefined, onError: (error: unknown) => void) {
  const [state, setState] = useState<PdfBytesState>(INITIAL_STATE);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const controller = new AbortController();
    setState(INITIAL_STATE);

    const load = async (): Promise<Uint8Array> => {
      if (blob) return new Uint8Array(await blob.arrayBuffer());
      if (!url) throw new Error('A PDF file source is required.');
      const response = await fetch(url, { credentials: 'include', signal: controller.signal });
      if (!response.ok) throw new Error(`Failed to download the PDF (status ${response.status}).`);
      return readWithProgress(response, (progress) => setState({ bytes: null, progress }));
    };

    load().then(
      (bytes) => {
        if (!controller.signal.aborted) setState({ bytes, progress: 1 });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Failed to load PDF file:', error);
        onErrorRef.current(error);
      }
    );

    return () => controller.abort();
  }, [blob, url]);

  return state;
}
