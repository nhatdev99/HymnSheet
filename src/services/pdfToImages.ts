import { isNativeOmrAvailable, renderNativePdfPages } from '../../modules/hymnsheet-omr';

export type RenderedPdfPage = {
  pageNumber: number;
  base64: string;
  mimeType: 'image/jpeg';
  previewUri: string;
};

export const SUPPORTS_PDF_RENDER = isNativeOmrAvailable();

/**
 * Native iOS (PDFKit) & Android (PdfRenderer) offline PDF-to-JPEG page splitter.
 */
export async function renderPdfToImages(uri: string, maxPages = 12): Promise<RenderedPdfPage[]> {
  return renderNativePdfPages(uri, maxPages);
}
