import { exportScoreToJson } from '../music/jsonExport';
import { exportScoreToMusicXml } from '../music/musicxmlExport';
import { buildPrintableSheetHtml, PrintOptions } from '../music/pdfHtmlExport';
import type { Score } from '../music/types';

export function sanitizeFilename(title: string, fallback = 'ban-nhac'): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s-_]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return normalized || fallback;
}

function openPrintWindow(html: string): void {
  const win = (globalThis as unknown as {
    window?: {
      open: (u?: string, t?: string) => {
        document: { open: () => void; write: (s: string) => void; close: () => void };
        focus: () => void;
        print: () => void;
      } | null;
    };
  }).window;

  const popup = win?.open('', '_blank');
  if (!popup) {
    throw new Error('Trình duyệt đang chặn cửa sổ in. Hãy cho phép bật cửa sổ mới rồi thử lại.');
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  setTimeout(() => popup.print(), 200);
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const g = globalThis as unknown as {
    document?: {
      createElement: (tag: string) => {
        href: string;
        download: string;
        click: () => void;
      };
    };
    URL?: {
      createObjectURL: (blob: Blob) => string;
      revokeObjectURL: (url: string) => void;
    };
  };
  if (!g.document || !g.URL) {
    throw new Error('Trình duyệt không hỗ trợ tải tệp trực tiếp.');
  }
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = g.URL.createObjectURL(blob);
  const link = g.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => g.URL?.revokeObjectURL(url), 1000);
}

export async function shareScorePdf(score: Score, options?: PrintOptions): Promise<void> {
  const html = buildPrintableSheetHtml(score, options);
  openPrintWindow(html);
}

export async function printScoreDirect(score: Score, options?: PrintOptions): Promise<void> {
  const html = buildPrintableSheetHtml(score, options);
  openPrintWindow(html);
}

export async function shareScoreTextFile(score: Score, format: 'json' | 'xml'): Promise<void> {
  const content = format === 'json' ? exportScoreToJson(score) : exportScoreToMusicXml(score);
  const ext = format === 'json' ? 'json' : 'xml';
  const filename = `${sanitizeFilename(score.title)}.${ext}`;
  downloadTextFile(filename, content, format === 'json' ? 'application/json' : 'application/xml');
}
