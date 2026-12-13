import AsyncStorage from '@react-native-async-storage/async-storage';
import { coerceScore, ScanResult } from '../score';

const SETTINGS_KEY = 'hymnsheet:settings:v1';

export const BUILTIN_WORKER_URL = 'https://hymnsheet-omr-worker.thanhnhattnn.workers.dev';
export const DEFAULT_WORKER_URL = (
  process.env.EXPO_PUBLIC_OMR_WORKER_URL ?? BUILTIN_WORKER_URL
)
  .trim()
  .replace(/\/+$/, '');

export type OmrSettings = {
  workerUrl: string;
  apiToken: string;
};

export type WorkerHealth = {
  ok: boolean;
  engine: string;
  model: string;
  authRequired: boolean;
  rateLimitPerHour?: number;
};

export async function loadOmrSettings(): Promise<OmrSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { workerUrl: '', apiToken: '' };
    const parsed = JSON.parse(raw) as Partial<OmrSettings>;
    return {
      workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl.trim() : '',
      apiToken: typeof parsed.apiToken === 'string' ? parsed.apiToken.trim() : '',
    };
  } catch {
    return { workerUrl: '', apiToken: '' };
  }
}

export async function saveOmrSettings(settings: OmrSettings): Promise<void> {
  const cleaned: OmrSettings = {
    workerUrl: settings.workerUrl.trim().replace(/\/+$/, ''),
    apiToken: settings.apiToken.trim(),
  };
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(cleaned));
}

export function resolveWorkerUrl(settings: OmrSettings): string {
  const custom = settings.workerUrl.trim().replace(/\/+$/, '');
  return custom || DEFAULT_WORKER_URL;
}

export async function checkWorkerHealth(workerUrl: string, apiToken?: string): Promise<WorkerHealth> {
  const base = workerUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw new Error('Chưa cấu hình URL Cloudflare Worker.');
  }

  const headers: Record<string, string> = {};
  if (apiToken?.trim()) {
    headers.Authorization = `Bearer ${apiToken.trim()}`;
  }

  const res = await fetch(`${base}/health`, { method: 'GET', headers });
  if (!res.ok) {
    throw new Error(`Máy chủ phản hồi lỗi HTTP ${res.status}.`);
  }
  const data = (await res.json()) as Partial<WorkerHealth>;
  if (!data.ok) {
    throw new Error('Máy chủ Cloudflare Worker không sẵn sàng.');
  }
  return {
    ok: true,
    engine: data.engine ?? 'cloudflare-workers-ai',
    model: data.model ?? 'unknown',
    authRequired: Boolean(data.authRequired),
    rateLimitPerHour: data.rateLimitPerHour,
  };
}

export async function scanSheetImage(params: {
  workerUrl: string;
  apiToken?: string;
  imageBase64: string;
  mimeType: string;
  fileName?: string;
  signal?: AbortSignal;
}): Promise<ScanResult> {
  const base = params.workerUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw new Error(
      'Chưa có URL Cloudflare Worker. Hãy triển khai omr-worker và gắn EXPO_PUBLIC_OMR_WORKER_URL hoặc nhập trong mục Cài đặt.',
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiToken?.trim()) {
    headers.Authorization = `Bearer ${params.apiToken.trim()}`;
  }

  const res = await fetch(`${base}/api/v1/scan`, {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      fileName: params.fileName,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    score?: unknown;
    warnings?: unknown;
    model?: unknown;
    error?: unknown;
  };

  if (!res.ok) {
    const serverMsg = typeof payload.error === 'string' ? payload.error : `Lỗi máy chủ (HTTP ${res.status}).`;
    if (res.status === 401) {
      throw new Error('Worker yêu cầu mã truy cập (API Token). Hãy nhập trong mục Cài đặt.');
    }
    if (res.status === 429) {
      throw new Error(serverMsg);
    }
    throw new Error(serverMsg);
  }

  const score = coerceScore(payload.score);
  if (!score) {
    throw new Error('Dữ liệu bản nhạc trả về từ Cloudflare Worker không hợp lệ.');
  }

  const warnings = Array.isArray(payload.warnings)
    ? payload.warnings.filter((w): w is string => typeof w === 'string')
    : [];

  return {
    score,
    warnings,
    model: typeof payload.model === 'string' ? payload.model : undefined,
  };
}
