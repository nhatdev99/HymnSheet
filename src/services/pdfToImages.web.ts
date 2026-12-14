export type RenderedPdfPage = {
  pageNumber: number;
  base64: string;
  mimeType: 'image/jpeg';
  previewUri: string;
};

export const SUPPORTS_PDF_RENDER = true;

type PdfJsLib = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<PdfDocument> };
};

type PdfDocument = {
  numPages: number;
  getPage: (num: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: { canvasContext: unknown; viewport: unknown }) => { promise: Promise<void> };
  }>;
};

const PDFJS_CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.min.mjs';
const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.worker.min.mjs';

let cachedPdfJs: PdfJsLib | null = null;

async function loadPdfJs(): Promise<PdfJsLib> {
  if (cachedPdfJs) return cachedPdfJs;
  // Runtime browser dynamic ESM import (kept opaque to Metro bundler)
  const dynamicImport = new Function('url', 'return import(url)') as (url: string) => Promise<PdfJsLib>;
  const lib = await dynamicImport(PDFJS_CDN_URL);
  lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  cachedPdfJs = lib;
  return lib;
}

/**
 * Web-only: renders up to 8 pages of a selected PDF into crisp JPEG images right inside the browser
 * so each page can be selected and scanned via Cloudflare Workers AI without server-side PDF binaries.
 */
export async function renderPdfToImages(uri: string, maxPages = 12): Promise<RenderedPdfPage[]> {
  const response = await fetch(uri);
  const buffer = await response.arrayBuffer();
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;

  const pageCount = Math.min(doc.numPages, maxPages);
  const pages: RenderedPdfPage[] = [];
  const docRef = (globalThis as unknown as { document?: { createElement: (tag: string) => unknown } }).document;
  if (!docRef) {
    throw new Error('Trình duyệt hiện tại chưa hỗ trợ tách trang từ tệp .pdf.');
  }

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = docRef.createElement('canvas') as {
      width: number;
      height: number;
      getContext: (type: string) => unknown;
      toDataURL: (mime: string, quality?: number) => string;
    };
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    pages.push({
      pageNumber: p,
      base64,
      mimeType: 'image/jpeg',
      previewUri: dataUrl,
    });
  }

  return pages;
}
