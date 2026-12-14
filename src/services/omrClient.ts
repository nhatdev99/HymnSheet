import { coerceScore, ScanResult } from '../score';

const BUILTIN_ENDPOINT = 'https://hymnsheet-omr-worker.thanhnhattnn.workers.dev';
const SCAN_ENDPOINT = (process.env.EXPO_PUBLIC_OMR_WORKER_URL ?? BUILTIN_ENDPOINT)
  .trim()
  .replace(/\/+$/, '');

export async function scanSheetImage(params: {
  imageBase64: string;
  mimeType: string;
  fileName?: string;
  signal?: AbortSignal;
}): Promise<ScanResult> {
  if (!SCAN_ENDPOINT) {
    throw new Error('Dịch vụ nhận diện qua mạng hiện chưa sẵn sàng. Bạn có thể chuyển sang chế độ trên máy.');
  }

  let res: Response;
  try {
    res = await fetch(`${SCAN_ENDPOINT}/api/v1/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: params.signal,
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        fileName: params.fileName,
      }),
    });
  } catch (err) {
    if (params.signal?.aborted) {
      throw err;
    }
    throw new Error(
      'Không kết nối được dịch vụ nhận diện qua mạng. Hãy kiểm tra đường truyền hoặc dùng chế độ trên máy.',
    );
  }

  const payload = (await res.json().catch(() => ({}))) as {
    score?: unknown;
    warnings?: unknown;
    model?: unknown;
    error?: unknown;
  };

  if (!res.ok) {
    if (res.status === 429) {
      throw new Error(
        'Bạn đã dùng hết lượt nhận diện nhanh trong giờ này. Vui lòng thử lại sau hoặc dùng chế độ trên máy.',
      );
    }
    if (res.status === 413) {
      throw new Error('Ảnh quá lớn, vui lòng chọn ảnh nhẹ hơn hoặc cắt gọn phần bản nhạc.');
    }
    throw new Error('Không thể nhận diện bản nhạc lúc này. Vui lòng thử lại sau hoặc dùng chế độ trên máy.');
  }

  const score = coerceScore(payload.score);
  if (!score) {
    throw new Error('Chưa nhận diện được nốt nhạc rõ ràng từ ảnh này. Hãy thử ảnh thẳng và sắc nét hơn.');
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
