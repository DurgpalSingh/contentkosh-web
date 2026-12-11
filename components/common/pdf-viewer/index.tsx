'use client';

import dynamic from 'next/dynamic';

export type { PdfViewerProps } from './types';

/** The PDF engine needs the browser (WebAssembly and a worker), so it is never rendered on the server. */
export const PdfViewer = dynamic(() => import('./PdfViewerClient'), { ssr: false });
