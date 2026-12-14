import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativePdfPage = {
  pageNumber: number;
  base64: string;
  mimeType: 'image/jpeg';
  previewUri: string;
};

export type NativeDecodedToken = {
  rhythmId: number;
  pitchId: number;
  liftId: number;
  positionId: number;
  articulationId?: number;
  slurId: number;
  /** Normalized horizontal position within the staff (0..1) */
  xNorm: number;
};

export type NativeStaffBox = {
  yTopNorm: number;
  yBottomNorm: number;
  xLeftNorm: number;
  xRightNorm: number;
  tokens: NativeDecodedToken[];
};

export type NativeOcrBox = {
  text: string;
  xCenterNorm: number;
  yCenterNorm: number;
  widthNorm: number;
  heightNorm: number;
};

export type NativeOmrOutput = {
  staves: NativeStaffBox[];
  ocrBoxes: NativeOcrBox[];
  imageWidth: number;
  imageHeight: number;
};

type HymnSheetOmrNativeInterface = {
  renderPdfPages(uri: string, maxPages: number): Promise<NativePdfPage[]>;
  unzipOnnxFile(zipUri: string, destDirUri: string): Promise<string[]>;
  runOfflineOmr(
    imageUri: string,
    encoderPath: string,
    decoderPath: string,
  ): Promise<NativeOmrOutput>;
};

const NativeModule = requireOptionalNativeModule<HymnSheetOmrNativeInterface>('HymnSheetOmr');

export function isNativeOmrAvailable(): boolean {
  return NativeModule !== null;
}

export async function renderNativePdfPages(uri: string, maxPages = 12): Promise<NativePdfPage[]> {
  if (!NativeModule) {
    throw new Error('Thiết bị hiện chưa hỗ trợ tách trang .pdf trên nền tảng này.');
  }
  return NativeModule.renderPdfPages(uri, maxPages);
}

export async function unzipNativeOnnx(zipUri: string, destDirUri: string): Promise<string[]> {
  if (!NativeModule) {
    throw new Error('Không tìm thấy bộ giải nén trên thiết bị.');
  }
  return NativeModule.unzipOnnxFile(zipUri, destDirUri);
}

export async function runNativeOfflineOmr(
  imageUri: string,
  encoderPath: string,
  decoderPath: string,
): Promise<NativeOmrOutput> {
  if (!NativeModule) {
    throw new Error('Tính năng nhận diện trên máy chỉ hỗ trợ trên ứng dụng điện thoại.');
  }
  return NativeModule.runOfflineOmr(imageUri, encoderPath, decoderPath);
}
