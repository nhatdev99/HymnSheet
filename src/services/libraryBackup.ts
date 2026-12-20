import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { coerceScore, Score } from '../score';
import type { Setlist } from './performanceStorage';

export type LibraryBackupPayload = {
  format: 'hymnsheet-backup';
  version: 1;
  exportedAt: number;
  scores: Score[];
  setlists: Setlist[];
};

export function serializeLibraryBackup(scores: Score[], setlists: Setlist[]): string {
  const payload: LibraryBackupPayload = {
    format: 'hymnsheet-backup',
    version: 1,
    exportedAt: Date.now(),
    scores,
    setlists,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseLibraryBackup(rawText: string): { scores: Score[]; setlists: Setlist[] } {
  const parsed: unknown = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Tệp sao lưu không hợp lệ.');
  }
  const obj = parsed as Partial<LibraryBackupPayload>;
  if (obj.format !== 'hymnsheet-backup' || !Array.isArray(obj.scores)) {
    // Also tolerate raw array of scores
    if (Array.isArray(parsed)) {
      const scores = parsed.map(coerceScore).filter((s): s is Score => s !== null);
      if (scores.length === 0) throw new Error('Không tìm thấy bản nhạc hợp lệ trong tệp.');
      return { scores, setlists: [] };
    }
    throw new Error('Đây không phải tệp sao lưu thư viện của HymnSheet.');
  }

  const scores = obj.scores.map(coerceScore).filter((s): s is Score => s !== null);
  const setlists: Setlist[] = Array.isArray(obj.setlists)
    ? obj.setlists.filter(
        (sl): sl is Setlist =>
          Boolean(sl) &&
          typeof sl === 'object' &&
          typeof sl.id === 'string' &&
          typeof sl.name === 'string' &&
          Array.isArray(sl.scoreIds),
      )
    : [];

  return { scores, setlists };
}

export async function exportFullLibraryBackup(
  scores: Score[],
  setlists: Setlist[],
): Promise<void> {
  const json = serializeLibraryBackup(scores, setlists);
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `HymnSheet-Backup-${dateTag}.json`;

  if (Platform.OS === 'web') {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const file = new ExpoFile(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(json);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Lưu tệp sao lưu thư viện HymnSheet',
    UTI: 'public.json',
  });
}

export async function pickAndParseLibraryBackup(): Promise<{
  scores: Score[];
  setlists: Setlist[];
} | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets[0]) return null;
  const res = await fetch(picked.assets[0].uri);
  const text = await res.text();
  return parseLibraryBackup(text);
}
