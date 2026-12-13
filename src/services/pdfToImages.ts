export type RenderedPdfPage = {
  pageNumber: number;
  base64: string;
  mimeType: 'image/jpeg';
  previewUri: string;
};

export const SUPPORTS_PDF_RENDER = false;

/**
 * Native fallback: PDF page splitting is available on Web.
 * On iOS/Android, users can take photos/select page images or import MusicXML (.xml) offline.
 */
export async function renderPdfToImages(_uri: string): Promise<RenderedPdfPage[]> {
  throw new Error(
    'Tách trang PDF trực tiếp chỉ hỗ trợ trên bản Web. Trên điện thoại, hãy chụp/chọn ảnh từng trang nhạc hoặc nhập file MusicXML (.xml).',
  );
}
