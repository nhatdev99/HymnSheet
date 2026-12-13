import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { parseMusicXmlToScore } from '../music/musicxmlImport';
import {
  keyLabel,
  METERS,
  Meter,
  ScanResult,
  Score,
} from '../score';
import {
  OmrSettings,
  resolveWorkerUrl,
  scanSheetImage,
} from '../services/omrClient';
import {
  RenderedPdfPage,
  renderPdfToImages,
  SUPPORTS_PDF_RENDER,
} from '../services/pdfToImages';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';
import { ScoreSheet } from './ScoreSheet';

type Props = {
  visible: boolean;
  settings: OmrSettings;
  canAppendToActive: boolean;
  onCreateNew: (score: Score) => void;
  onAppendMeasures?: (score: Score) => void;
  onOpenSettings: () => void;
  onClose: () => void;
};

type Stage = 'pick' | 'pdf-pages' | 'scanning' | 'review';

async function uriToBase64(uri: string): Promise<{ base64: string; mimeType: string }> {
  if (uri.startsWith('data:')) {
    const match = /^data:([^;]+);base64,(.*)$/.exec(uri);
    if (match) return { mimeType: match[1], base64: match[2] };
  }
  const res = await fetch(uri);
  const blob = await res.blob();
  const mimeType = blob.type || 'image/jpeg';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không đọc được dữ liệu ảnh.'));
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.readAsDataURL(blob);
  });
  const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
  return { base64, mimeType };
}

export function ScanModal({
  visible,
  settings,
  canAppendToActive,
  onCreateNew,
  onAppendMeasures,
  onOpenSettings,
  onClose,
}: Props) {
  const [stage, setStage] = useState<Stage>('pick');
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [pdfTitle, setPdfTitle] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const workerUrl = resolveWorkerUrl(settings);

  function resetAndClose() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStage('pick');
    setProgressText('');
    setError('');
    setPdfPages([]);
    setResult(null);
    onClose();
  }

  async function runCloudflareScan(imageBase64: string, mimeType: string, fileName?: string) {
    if (!workerUrl) {
      setError(
        'Chưa có URL Cloudflare Worker. Hãy bấm “Cài đặt Worker” để cấu hình hoặc dùng nút “Nhập MusicXML (.xml)” offline.',
      );
      return;
    }

    setError('');
    setStage('scanning');
    setProgressText('Đang gửi ảnh lên Cloudflare Workers AI và phân tích nốt nhạc, hợp âm & lời…');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const scanRes = await scanSheetImage({
        workerUrl,
        apiToken: settings.apiToken,
        imageBase64,
        mimeType,
        fileName,
        signal: controller.signal,
      });
      setResult(scanRes);
      setStage('review');
    } catch (err) {
      if (controller.signal.aborted) {
        setStage('pick');
        setProgressText('');
        return;
      }
      setError(err instanceof Error ? err.message : 'Quét ảnh thất bại.');
      setStage('pick');
    } finally {
      abortRef.current = null;
    }
  }

  async function handlePickImage(fromCamera: boolean) {
    setError('');
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError('Cần cấp quyền máy ảnh để chụp bản nhạc.');
          return;
        }
      }
      const picked = fromCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.85,
            base64: true,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.85,
            base64: true,
          });

      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      let base64 = asset.base64;
      let mimeType = asset.mimeType || 'image/jpeg';
      if (!base64) {
        const converted = await uriToBase64(asset.uri);
        base64 = converted.base64;
        mimeType = converted.mimeType;
      }
      await runCloudflareScan(base64, mimeType, asset.fileName ?? undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không chọn được ảnh bản nhạc.');
    }
  }

  async function handlePickPdf() {
    setError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setStage('scanning');
      setProgressText('Đang tách các trang PDF thành ảnh ngay trên trình duyệt…');
      const pages = await renderPdfToImages(asset.uri);
      if (pages.length === 0) {
        setError('File PDF không có trang nào.');
        setStage('pick');
        return;
      }
      setPdfTitle(asset.name.replace(/\.pdf$/i, ''));
      setPdfPages(pages);
      setStage('pdf-pages');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tách được trang từ file PDF.');
      setStage('pick');
    }
  }

  async function handleImportMusicXml() {
    setError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/xml', 'text/xml', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setStage('scanning');
      setProgressText('Đang đọc file MusicXML offline…');
      const res = await fetch(asset.uri);
      const xmlText = await res.text();
      const parsed = parseMusicXmlToScore(xmlText, asset.name.replace(/\.(musicxml|xml)$/i, ''));
      setResult(parsed);
      setStage('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được file MusicXML.');
      setStage('pick');
    }
  }

  function updateDraft(patch: Partial<Score>) {
    if (!result) return;
    setResult({ ...result, score: { ...result.score, ...patch } });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={resetAndClose}>
      <Pressable style={styles.backdrop} onPress={resetAndClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {stage === 'review'
                ? 'Duyệt kết quả nhận diện'
                : stage === 'pdf-pages'
                  ? 'Chọn trang PDF để quét'
                  : 'Quét & Nhập tài liệu nhạc'}
            </Text>
            <Button label="Đóng" tone="ghost" compact onPress={resetAndClose} />
          </View>

          {stage === 'pick' && (
            <ScrollView contentContainerStyle={styles.body}>
              <Text style={styles.hint}>
                Chụp hoặc chọn ảnh trang bản nhạc rõ nét, đủ sáng. Kết quả sẽ mở ở bước Duyệt để bạn
                kiểm tra trước khi tạo bản mới hoặc nối vào bản nhạc đang soạn.
              </Text>

              <View style={styles.workerRow}>
                <View style={styles.workerInfo}>
                  <Text style={styles.label}>Máy chủ quét (Cloudflare Workers AI)</Text>
                  <Text numberOfLines={1} style={styles.meta}>
                    {workerUrl || 'Chưa cấu hình URL Worker (vẫn dùng được nhập MusicXML offline)'}
                  </Text>
                </View>
                <Button label="Cài đặt Worker" compact onPress={onOpenSettings} />
              </View>

              <View style={styles.actionGrid}>
                {Platform.OS !== 'web' && (
                  <Button
                    label="Chụp ảnh bản nhạc"
                    tone="primary"
                    onPress={() => handlePickImage(true)}
                  />
                )}
                <Button
                  label="Chọn ảnh bản nhạc (JPG/PNG)"
                  tone="primary"
                  onPress={() => handlePickImage(false)}
                />
                {SUPPORTS_PDF_RENDER && (
                  <Button label="Chọn file PDF (tách từng trang)" onPress={handlePickPdf} />
                )}
                <Button
                  label="Nhập file MusicXML (.xml · Offline)"
                  tone="gold"
                  onPress={handleImportMusicXml}
                />
              </View>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
            </ScrollView>
          )}

          {stage === 'pdf-pages' && (
            <ScrollView contentContainerStyle={styles.body}>
              <Text style={styles.hint}>
                Chọn từng trang để quét lên Cloudflare Workers AI (sau khi duyệt trang 1, bạn có thể
                dùng nút “Nối vào bản hiện tại” cho trang 2, 3…).
              </Text>
              <View style={styles.pdfGrid}>
                {pdfPages.map(page => (
                  <Pressable
                    key={page.pageNumber}
                    style={styles.pdfCard}
                    onPress={() =>
                      runCloudflareScan(
                        page.base64,
                        page.mimeType,
                        `${pdfTitle}-trang-${page.pageNumber}.jpg`,
                      )
                    }
                  >
                    <Image source={{ uri: page.previewUri }} style={styles.pdfThumb} resizeMode="contain" />
                    <Text style={styles.pdfLabel}>Quét trang {page.pageNumber}</Text>
                  </Pressable>
                ))}
              </View>
              <Button label="‹ Quay lại" tone="ghost" compact onPress={() => setStage('pick')} />
            </ScrollView>
          )}

          {stage === 'scanning' && (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={p.accent} />
              <Text style={styles.loadingText}>{progressText}</Text>
              <Button
                label="Hủy quét"
                danger
                compact
                onPress={() => {
                  abortRef.current?.abort();
                  setStage('pick');
                }}
              />
            </View>
          )}

          {stage === 'review' && result && (
            <ScrollView contentContainerStyle={styles.body}>
              <View style={styles.reviewMetaRow}>
                <View style={styles.reviewTitleField}>
                  <Text style={styles.label}>Tên bản nhạc</Text>
                  <TextInput
                    value={result.score.title}
                    onChangeText={title => updateDraft({ title })}
                    style={styles.input}
                    placeholder="Tên bản nhạc..."
                    placeholderTextColor={p.muted}
                  />
                </View>
                <View style={styles.reviewInfoCol}>
                  <Text style={styles.label}>Giọng · Số ô</Text>
                  <Text style={styles.summaryPill}>
                    {keyLabel(result.score.key)} · {result.score.measures.length} ô · {result.score.verseCount} lời
                  </Text>
                </View>
              </View>

              <View style={styles.meterRow}>
                <Text style={styles.label}>Nhịp:</Text>
                {METERS.map(m => (
                  <Button
                    key={m}
                    label={m}
                    compact
                    selected={result.score.meter === m}
                    onPress={() => updateDraft({ meter: m as Meter })}
                  />
                ))}
              </View>

              {result.warnings.length > 0 && (
                <View style={styles.warningBox}>
                  <Text style={styles.warningHeading}>Lưu ý cần kiểm tra ({result.warnings.length})</Text>
                  {result.warnings.map((w, idx) => (
                    <Text key={idx} style={styles.warningText}>
                      • {w}
                    </Text>
                  ))}
                </View>
              )}

              <View style={styles.previewWrap}>
                <ScoreSheet
                  score={result.score}
                  viewMode="system"
                  activeMeasure={0}
                  selectedEntry={null}
                  readOnly
                />
              </View>

              <View style={styles.reviewActions}>
                <Button label="Quét trang khác" tone="ghost" compact onPress={() => setStage('pick')} />
                <View style={styles.reviewCtaGroup}>
                  {canAppendToActive && onAppendMeasures && (
                    <Button
                      label="+ Nối vào bản hiện tại"
                      compact
                      onPress={() => {
                        onAppendMeasures(result.score);
                        resetAndClose();
                      }}
                    />
                  )}
                  <Button
                    label="Tạo bản nhạc mới"
                    tone="primary"
                    compact
                    onPress={() => {
                      onCreateNew(result.score);
                      resetAndClose();
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 56, 48, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 780,
    maxHeight: '90%',
    backgroundColor: p.paper,
    borderRadius: 20,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: p.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    color: p.ink,
    fontFamily: fonts.display,
    fontSize: 22,
  },
  body: {
    gap: 12,
    paddingBottom: 6,
  },
  hint: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  meta: {
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: p.input,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
  },
  workerInfo: {
    flex: 1,
    gap: 2,
  },
  actionGrid: {
    gap: 8,
  },
  errorBox: {
    backgroundColor: '#fcebec',
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    color: p.danger,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 14,
  },
  loadingText: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 14,
    textAlign: 'center',
  },
  pdfGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pdfCard: {
    width: 150,
    backgroundColor: p.input,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p.border,
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  pdfThumb: {
    width: 132,
    height: 170,
    backgroundColor: '#ffffff',
    borderRadius: 6,
  },
  pdfLabel: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  reviewMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'flex-end',
  },
  reviewTitleField: {
    flex: 1,
    minWidth: 200,
    gap: 4,
  },
  reviewInfoCol: {
    gap: 4,
  },
  summaryPill: {
    backgroundColor: p.accentSoft,
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 9,
  },
  meterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  input: {
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: fonts.body,
    fontSize: 13,
    color: p.ink,
  },
  warningBox: {
    backgroundColor: '#fef6e4',
    borderWidth: 1,
    borderColor: '#e9cc8c',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  warningHeading: {
    color: '#6b4714',
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  warningText: {
    color: '#6b4714',
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  previewWrap: {
    backgroundColor: '#eaf0e7',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
  },
  reviewActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  reviewCtaGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
