import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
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

export async function shareScorePdf(score: Score, options?: PrintOptions): Promise<void> {
  const html = buildPrintableSheetHtml(score, options);
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
  });

  const filename = `${sanitizeFilename(score.title)}.pdf`;
  const target = new File(Paths.cache, filename);
  if (target.exists) {
    target.delete();
  }
  const generated = new File(uri);
  generated.move(target);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    await Print.printAsync({ html });
    return;
  }
  await Sharing.shareAsync(target.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: `Chia sẻ ${filename}`,
  });
}

export async function printScoreDirect(score: Score, options?: PrintOptions): Promise<void> {
  const html = buildPrintableSheetHtml(score, options);
  await Print.printAsync({ html });
}

export async function shareScoreTextFile(score: Score, format: 'json' | 'xml'): Promise<void> {
  const content = format === 'json' ? exportScoreToJson(score) : exportScoreToMusicXml(score);
  const ext = format === 'json' ? 'json' : 'xml';
  const filename = `${sanitizeFilename(score.title)}.${ext}`;

  const file = new File(Paths.cache, filename);
  if (file.exists) {
    file.delete();
  }
  file.create({ overwrite: true });
  file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị chưa hỗ trợ hộp thoại chia sẻ tệp.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: format === 'json' ? 'application/json' : 'application/xml',
    UTI: format === 'json' ? 'public.json' : 'public.xml',
    dialogTitle: `Chia sẻ ${filename}`,
  });
}
