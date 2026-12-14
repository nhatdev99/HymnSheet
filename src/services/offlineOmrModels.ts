import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import {
  isNativeOmrAvailable,
  runNativeOfflineOmr,
  unzipNativeOnnx,
} from '../../modules/hymnsheet-omr';
import { decodeHomrToScore } from '../music/homrDecoder';
import type { ScanResult } from '../music/types';

export type OfflinePackStatus = {
  supported: boolean;
  installed: boolean;
  totalBytes: number;
  estimatedDownloadMb: number;
};

export type OfflineDownloadProgress = {
  percent: number;
  label: string;
};

const MODEL_PACK = [
  {
    id: 'encoder',
    label: 'gói phân tích khuông nhạc (1/2)',
    zipName: 'encoder_617.zip',
    targetFile: 'encoder_pytorch_model_617.onnx',
    url: 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.zip',
    approxBytes: 48_300_000,
  },
  {
    id: 'decoder',
    label: 'gói đọc nốt nhạc (2/2)',
    zipName: 'decoder_617.zip',
    targetFile: 'decoder_pytorch_model_617.onnx',
    url: 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/decoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.zip',
    approxBytes: 38_500_000,
  },
] as const;

const TOTAL_APPROX_BYTES = MODEL_PACK.reduce((sum, m) => sum + m.approxBytes, 0);

function getModelsDir(): Directory {
  return new Directory(Paths.document, 'hymnsheet-offline-pack');
}

function findOnnxFile(dir: Directory, prefix: string): File | null {
  if (!dir.exists) return null;
  for (const item of dir.list()) {
    if (item instanceof File && item.name.startsWith(prefix) && item.name.endsWith('.onnx')) {
      return item;
    }
  }
  return null;
}

export async function getOfflinePackStatus(): Promise<OfflinePackStatus> {
  const supported = isNativeOmrAvailable();
  if (!supported) {
    return {
      supported: false,
      installed: false,
      totalBytes: 0,
      estimatedDownloadMb: Math.round(TOTAL_APPROX_BYTES / (1024 * 1024)),
    };
  }

  const dir = getModelsDir();
  const encoderFile = findOnnxFile(dir, 'encoder');
  const decoderFile = findOnnxFile(dir, 'decoder');
  const installed = Boolean(encoderFile?.exists && decoderFile?.exists);
  const totalBytes = (encoderFile?.size ?? 0) + (decoderFile?.size ?? 0);

  return {
    supported: true,
    installed,
    totalBytes,
    estimatedDownloadMb: Math.round(TOTAL_APPROX_BYTES / (1024 * 1024)),
  };
}

export async function downloadOfflinePack(
  onProgress?: (progress: OfflineDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<OfflinePackStatus> {
  if (!isNativeOmrAvailable()) {
    throw new Error('Tính năng nhận diện không cần mạng chỉ hỗ trợ trên ứng dụng điện thoại.');
  }

  const dir = getModelsDir();
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }

  let completedApprox = 0;

  for (const item of MODEL_PACK) {
    if (signal?.aborted) {
      throw new Error('Đã hủy tải gói nhận diện trên máy.');
    }

    const existing = findOnnxFile(dir, item.id);
    if (existing?.exists && (existing.size ?? 0) > 1_000_000) {
      completedApprox += item.approxBytes;
      continue;
    }

    const zipFile = new File(dir, item.zipName);
    if (zipFile.exists) zipFile.delete();

    onProgress?.({
      percent: Math.round((completedApprox / TOTAL_APPROX_BYTES) * 100),
      label: `Đang tải ${item.label}…`,
    });

    const task = new DownloadTask(item.url, zipFile, {
      sessionType: 'foreground',
      signal,
      onProgress: prog => {
        const written = prog.bytesWritten ?? 0;
        const overall = Math.min(0.95, (completedApprox + written) / TOTAL_APPROX_BYTES);
        onProgress?.({
          percent: Math.round(overall * 100),
          label: `Đang tải ${item.label}…`,
        });
      },
    });

    const downloaded = await task.downloadAsync();
    if (!downloaded || !zipFile.exists) {
      throw new Error(`Không tải được ${item.label}. Hãy kiểm tra kết nối mạng và thử lại.`);
    }

    onProgress?.({
      percent: Math.min(98, Math.round(((completedApprox + item.approxBytes) / TOTAL_APPROX_BYTES) * 100)),
      label: `Đang cài đặt ${item.label}…`,
    });

    await unzipNativeOnnx(zipFile.uri, dir.uri);
    if (zipFile.exists) zipFile.delete();
    completedApprox += item.approxBytes;
  }

  onProgress?.({ percent: 100, label: 'Đã sẵn sàng nhận diện không cần mạng!' });
  return getOfflinePackStatus();
}

export async function deleteOfflinePack(): Promise<OfflinePackStatus> {
  const dir = getModelsDir();
  if (dir.exists) {
    dir.delete();
  }
  return getOfflinePackStatus();
}

/**
 * Runs on-device sheet recognition (no internet required once the pack is downloaded).
 */
export async function scanImageOnDevice(
  imageUri: string,
  fallbackTitle?: string,
): Promise<ScanResult> {
  const dir = getModelsDir();
  const encoderFile = findOnnxFile(dir, 'encoder');
  const decoderFile = findOnnxFile(dir, 'decoder');
  if (!encoderFile?.exists || !decoderFile?.exists) {
    throw new Error('Chưa cài đặt gói nhận diện trên máy. Hãy tải gói 1 lần để sử dụng không cần mạng.');
  }

  let localImgUri = imageUri;
  let tempFile: File | null = null;

  // If imageUri is a data: URI (e.g. from PDF page render), write to temp cache file for native module
  if (imageUri.startsWith('data:')) {
    const base64 = imageUri.replace(/^data:[^;]+;base64,/, '');
    tempFile = new File(Paths.cache, `scan-page-${Date.now()}.jpg`);
    tempFile.create({ overwrite: true });
    tempFile.write(base64, { encoding: 'base64' });
    localImgUri = tempFile.uri;
  }

  try {
    const raw = await runNativeOfflineOmr(localImgUri, encoderFile.uri, decoderFile.uri);
    return decodeHomrToScore(raw, fallbackTitle);
  } catch {
    throw new Error(
      'Không thể đọc bản nhạc trên máy từ trang này. Bạn có thể thử ảnh rõ nét hơn hoặc chuyển sang chế độ Qua mạng.',
    );
  } finally {
    if (tempFile?.exists) {
      tempFile.delete();
    }
  }
}
