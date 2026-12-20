import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { isNativeOmrAvailable } from '../../modules/hymnsheet-omr';
import { parseJsonToScore, SAMPLE_SCORE_JSON } from '../music/jsonImport';
import { parseMusicXmlToScore } from '../music/musicxmlImport';
import {
  keyLabel,
  METERS,
  Meter,
  ScanResult,
  Score,
} from '../score';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
} from '../services/displaySettings';
import {
  downloadOfflinePack,
  getOfflinePackStatus,
  OfflineDownloadProgress,
  OfflinePackStatus,
  scanImageOnDevice,
} from '../services/offlineOmrModels';
import { scanSheetImage } from '../services/omrClient';
import {
  RenderedPdfPage,
  renderPdfToImages,
  SUPPORTS_PDF_RENDER,
} from '../services/pdfToImages';
import { fonts, palette as p } from '../theme';
import { AppIcon, hapticLight, TOUCH_MIN, typeScale, useAppTheme } from '../ui';
import { Button } from './Button';
import { ScoreSheet } from './ScoreSheet';

type Props = {
  canAppendToActive: boolean;
  displaySettings?: DisplaySettings;
  onCreateNew: (score: Score) => void;
  onAppendMeasures?: (score: Score) => void;
  onClose: () => void;
};

type Stage = 'pick' | 'paste-json' | 'pdf-pages' | 'scanning' | 'review';
type ScanMode = 'on-device' | 'online';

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

export function ScanScreen({
  canAppendToActive,
  displaySettings = DEFAULT_DISPLAY_SETTINGS,
  onCreateNew,
  onAppendMeasures,
  onClose,
}: Props) {
  const nativeSupported = isNativeOmrAvailable();

  const [stage, setStage] = useState<Stage>('pick');
  const [scanMode, setScanMode] = useState<ScanMode>(nativeSupported ? 'on-device' : 'online');
  const [packStatus, setPackStatus] = useState<OfflinePackStatus | null>(null);
  const [downloadingPack, setDownloadingPack] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<OfflineDownloadProgress | null>(null);

  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [selectedPdfPages, setSelectedPdfPages] = useState<number[]>([]);
  const [pdfTitle, setPdfTitle] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (nativeSupported) {
      getOfflinePackStatus()
        .then(setPackStatus)
        .catch(() => {});
    }
    return () => {
      abortRef.current?.abort();
      downloadAbortRef.current?.abort();
    };
  }, [nativeSupported]);

  function handleExit() {
    abortRef.current?.abort();
    abortRef.current = null;
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    onClose();
  }

  function handleBackButton() {
    setError('');
    if (stage === 'pick') {
      handleExit();
    } else if (stage === 'scanning') {
      abortRef.current?.abort();
      setStage(pdfPages.length > 0 ? 'pdf-pages' : 'pick');
    } else if (stage === 'review' && pdfPages.length > 0) {
      setStage('pdf-pages');
    } else {
      setStage('pick');
    }
  }

  async function handleDownloadPack() {
    setError('');
    setDownloadingPack(true);
    setDownloadProgress({ percent: 0, label: 'Đang chuẩn bị tải gói nhận diện…' });
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    try {
      const next = await downloadOfflinePack(setDownloadProgress, controller.signal);
      setPackStatus(next);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Không tải được gói nhận diện. Vui lòng thử lại.');
      }
    } finally {
      downloadAbortRef.current = null;
      setDownloadingPack(false);
      setDownloadProgress(null);
    }
  }

  async function recognizeSingleSource(params: {
    uri?: string;
    base64?: string;
    mimeType: string;
    fileName?: string;
    fallbackTitle?: string;
    signal?: AbortSignal;
  }): Promise<ScanResult> {
    if (scanMode === 'on-device' && nativeSupported) {
      if (!packStatus?.installed) {
        throw new Error(
          'Bạn chưa tải gói nhận diện trên máy. Hãy bấm nút tải gói ở trên hoặc chuyển sang chế độ Qua mạng.',
        );
      }
      const sourceUri =
        params.uri ?? (params.base64 ? `data:${params.mimeType};base64,${params.base64}` : '');
      if (!sourceUri) {
        throw new Error('Không tìm thấy dữ liệu ảnh để nhận diện.');
      }
      return scanImageOnDevice(sourceUri, params.fallbackTitle);
    }

    let base64 = params.base64;
    let mimeType = params.mimeType;
    if (!base64 && params.uri) {
      const converted = await uriToBase64(params.uri);
      base64 = converted.base64;
      mimeType = converted.mimeType;
    }
    if (!base64) {
      throw new Error('Không đọc được dữ liệu ảnh bản nhạc.');
    }

    return scanSheetImage({
      imageBase64: base64,
      mimeType,
      fileName: params.fileName,
      signal: params.signal,
    });
  }

  async function runSingleScan(params: {
    uri?: string;
    base64?: string;
    mimeType: string;
    fileName?: string;
    fallbackTitle?: string;
  }) {
    setError('');
    setPdfPages([]);
    setStage('scanning');
    setProgressText(
      scanMode === 'on-device' && nativeSupported
        ? 'Đang đọc khuông nhạc, hợp âm và lời bài hát ngay trên máy…'
        : 'Đang phân tích nốt nhạc, hợp âm và lời bài hát…',
    );
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const scanRes = await recognizeSingleSource({
        ...params,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        setStage('pick');
        setProgressText('');
        return;
      }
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

  async function runSelectedPdfPagesScan() {
    const pagesToScan = pdfPages.filter(pg => selectedPdfPages.includes(pg.pageNumber));
    if (pagesToScan.length === 0) {
      setError('Hãy chọn ít nhất 1 trang để nhận diện.');
      return;
    }

    setError('');
    setStage('scanning');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const pageResults: ScanResult[] = [];

      for (let i = 0; i < pagesToScan.length; i++) {
        if (controller.signal.aborted) {
          setStage('pdf-pages');
          setProgressText('');
          return;
        }
        const page = pagesToScan[i];
        setProgressText(
          `Đang nhận diện trang ${page.pageNumber} (${i + 1}/${pagesToScan.length})…`,
        );

        const pageResult = await recognizeSingleSource({
          uri: page.previewUri,
          base64: page.base64,
          mimeType: page.mimeType,
          fileName: `${pdfTitle || 'ban-nhac'}-trang-${page.pageNumber}.jpg`,
          fallbackTitle: pdfTitle || 'Bản nhạc từ tệp .pdf',
          signal: controller.signal,
        });
        pageResults.push(pageResult);
      }

      if (controller.signal.aborted || pageResults.length === 0) {
        setStage('pdf-pages');
        setProgressText('');
        return;
      }

      const first = pageResults[0].score;
      const mergedWarnings: string[] = [];
      pageResults.forEach((pr, idx) => {
        const pageNum = pagesToScan[idx].pageNumber;
        for (const w of pr.warnings) {
          mergedWarnings.push(pagesToScan.length > 1 ? `Trang ${pageNum}: ${w}` : w);
        }
      });

      const mergedScore: Score = {
        ...first,
        title:
          first.title && first.title !== 'Bản nhạc nhận diện trên máy'
            ? first.title
            : pdfTitle || first.title,
        verseCount: Math.max(...pageResults.map(pr => pr.score.verseCount)),
        measures: pageResults.flatMap(pr => pr.score.measures),
        updatedAt: Date.now(),
      };

      setResult({ score: mergedScore, warnings: mergedWarnings });
      setStage('review');
    } catch (err) {
      if (controller.signal.aborted) {
        setStage('pdf-pages');
        setProgressText('');
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể nhận diện các trang đã chọn.');
      setStage('pdf-pages');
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
            base64: scanMode === 'online',
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.85,
            base64: scanMode === 'online',
          });

      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      await runSingleScan({
        uri: asset.uri,
        base64: asset.base64 ?? undefined,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName ?? undefined,
        fallbackTitle: asset.fileName?.replace(/\.[^.]+$/, '') || undefined,
      });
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
      setProgressText('Đang tách từng trang từ tệp .pdf…');
      const pages = await renderPdfToImages(asset.uri, 12);
      if (pages.length === 0) {
        setError('Tệp .pdf không có trang nào.');
        setStage('pick');
        return;
      }
      setPdfTitle(asset.name.replace(/\.pdf$/i, ''));
      setPdfPages(pages);
      setSelectedPdfPages([pages[0].pageNumber]);
      setStage('pdf-pages');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tách được trang từ tệp .pdf.');
      setStage('pick');
    }
  }

  async function handleImportMusicXml() {
    setError('');
    setPdfPages([]);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/xml', 'text/xml', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setStage('scanning');
      setProgressText('Đang mở tệp .xml…');
      const res = await fetch(asset.uri);
      const xmlText = await res.text();
      const parsed = parseMusicXmlToScore(xmlText, asset.name.replace(/\.(musicxml|xml)$/i, ''));
      setResult(parsed);
      setStage('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được tệp .xml.');
      setStage('pick');
    }
  }

  async function handleImportJsonFile() {
    setError('');
    setPdfPages([]);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setStage('scanning');
      setProgressText('Đang mở tệp .json…');
      const res = await fetch(asset.uri);
      const rawText = await res.text();
      const parsed = parseJsonToScore(rawText, asset.name.replace(/\.json$/i, ''));
      setResult(parsed);
      setStage('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được tệp .json.');
      setStage('pick');
    }
  }

  function handleParsePastedJson() {
    setError('');
    setPdfPages([]);
    try {
      const parsed = parseJsonToScore(jsonInput);
      setResult(parsed);
      setStage('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nội dung tệp .json chưa hợp lệ.');
    }
  }

  function togglePdfPage(pageNumber: number) {
    setSelectedPdfPages(prev =>
      prev.includes(pageNumber)
        ? prev.filter(n => n !== pageNumber)
        : [...prev, pageNumber].sort((a, b) => a - b),
    );
  }

  function updateDraft(patch: Partial<Score>) {
    if (!result) return;
    setResult({ ...result, score: { ...result.score, ...patch } });
  }

  const onDeviceNeedsDownload =
    nativeSupported && scanMode === 'on-device' && packStatus !== null && !packStatus.installed;

  const screenTitle =
    stage === 'review'
      ? 'Xem trước bản nhạc'
      : stage === 'paste-json'
        ? 'Nhập từ nội dung .json'
        : stage === 'pdf-pages'
          ? 'Chọn trang .pdf để nhận diện'
          : 'Quét & Nhập bản nhạc';

  const { colors } = useAppTheme();

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.groupedBg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Apple HIG Top Navigation Bar */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.chromeBg,
            borderBottomColor: colors.separator,
          },
        ]}
      >
        <View style={styles.topBarInner}>
          <Pressable
            onPress={() => {
              hapticLight();
              handleBackButton();
            }}
            hitSlop={8}
            style={styles.navActionBtn}
            accessibilityRole="button"
            accessibilityLabel={stage === 'pick' ? 'Hủy' : 'Quay lại'}
          >
            {stage !== 'pick' ? (
              <AppIcon name="back" size={18} color={colors.tint} weight="semibold" />
            ) : null}
            <Text style={[styles.navActionText, { color: colors.tint }]}>
              {stage === 'pick' ? 'Hủy' : 'Quay lại'}
            </Text>
          </Pressable>
          <Text numberOfLines={1} style={[styles.topBarTitle, { color: colors.label }]}>
            {screenTitle}
          </Text>
          {stage !== 'pick' ? (
            <Pressable
              onPress={() => {
                hapticLight();
                handleExit();
              }}
              hitSlop={8}
              style={[styles.navActionBtn, styles.navActionRight]}
              accessibilityRole="button"
            >
              <Text style={[styles.navActionText, { color: colors.tint, fontWeight: '600' }]}>
                Xong
              </Text>
            </Pressable>
          ) : (
            <View style={styles.topBarSpacer} />
          )}
        </View>
      </View>

      {/* Main Scrollable Content */}
      {stage === 'scanning' ? (
        <View style={styles.loadingScreen}>
          <ActivityIndicator size="large" color={colors.tint} />
          <Text style={[styles.loadingText, { color: colors.label }]}>{progressText}</Text>
          <Button label="Hủy" danger onPress={handleBackButton} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
        >
          <View style={styles.pageInner}>
            {stage === 'pick' && (
              <View style={styles.card}>
                <Text style={styles.hint}>
                  Chụp ảnh bản nhạc, chọn tệp .pdf nhiều trang hoặc nhập trực tiếp tệp .json / .xml,
                  rồi xem trước toàn bộ bản nhạc trước khi lưu vào thư viện.
                </Text>

                {nativeSupported && (
                  <View style={styles.modeCard}>
                    <Text style={styles.label}>Chế độ nhận diện ảnh & tệp .pdf</Text>
                    <View style={styles.modeRow}>
                      <Button
                        label="Trên máy (không cần mạng)"
                        compact
                        selected={scanMode === 'on-device'}
                        onPress={() => {
                          setError('');
                          setScanMode('on-device');
                        }}
                      />
                      <Button
                        label="Qua mạng"
                        compact
                        selected={scanMode === 'online'}
                        onPress={() => {
                          setError('');
                          setScanMode('online');
                        }}
                      />
                    </View>

                    {onDeviceNeedsDownload && (
                      <View style={styles.downloadBanner}>
                        <Text style={styles.downloadHint}>
                          Cần tải 1 lần gói nhận diện (~{packStatus.estimatedDownloadMb} MB) để quét
                          bản nhạc ngay trên máy mà không cần mạng.
                        </Text>
                        {downloadingPack && downloadProgress ? (
                          <View style={styles.progressWrap}>
                            <View style={styles.progressTrack}>
                              <View
                                style={[
                                  styles.progressFill,
                                  { width: `${Math.max(4, downloadProgress.percent)}%` },
                                ]}
                              />
                            </View>
                            <View style={styles.progressFooter}>
                              <Text style={styles.progressLabel}>
                                {downloadProgress.label} ({downloadProgress.percent}%)
                              </Text>
                              <Button
                                label="Hủy"
                                danger
                                compact
                                onPress={() => {
                                  downloadAbortRef.current?.abort();
                                  setDownloadingPack(false);
                                  setDownloadProgress(null);
                                }}
                              />
                            </View>
                          </View>
                        ) : (
                          <Button
                            label={`Tải gói nhận diện (~${packStatus.estimatedDownloadMb} MB)`}
                            tone="primary"
                            compact
                            onPress={handleDownloadPack}
                          />
                        )}
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.actionGrid}>
                  {Platform.OS !== 'web' && (
                    <Button
                      label="Chụp ảnh bản nhạc"
                      tone="primary"
                      disabled={onDeviceNeedsDownload || downloadingPack}
                      onPress={() => handlePickImage(true)}
                    />
                  )}
                  <Button
                    label="Chọn ảnh bản nhạc (.jpg / .png)"
                    tone="primary"
                    disabled={onDeviceNeedsDownload || downloadingPack}
                    onPress={() => handlePickImage(false)}
                  />
                  {SUPPORTS_PDF_RENDER && (
                    <Button
                      label="Chọn tệp .pdf (tách từng trang)"
                      disabled={onDeviceNeedsDownload || downloadingPack}
                      onPress={handlePickPdf}
                    />
                  )}

                  <View style={styles.divider} />
                  <Text style={styles.label}>Nhập từ tệp có sẵn</Text>
                  <Button
                    label="Dán nội dung .json (kèm bản mẫu)"
                    tone="gold"
                    onPress={() => {
                      setError('');
                      setStage('paste-json');
                    }}
                  />
                  <Button label="Nhập tệp sao lưu (.json)" onPress={handleImportJsonFile} />
                  <Button label="Nhập tệp nhạc (.xml)" onPress={handleImportMusicXml} />
                </View>

                {error ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {stage === 'paste-json' && (
              <View style={styles.card}>
                <Text style={styles.hint}>
                  Dán nội dung bản nhạc định dạng .json vào ô bên dưới, hoặc bấm “Nạp bản mẫu” để
                  xem cách viết nhanh.
                </Text>

                <View style={styles.jsonToolbar}>
                  <Button
                    label="Nạp bản mẫu"
                    compact
                    onPress={() => {
                      setJsonInput(SAMPLE_SCORE_JSON);
                      setError('');
                    }}
                  />
                  <Button label="Chọn tệp .json" compact onPress={handleImportJsonFile} />
                  {jsonInput.length > 0 && (
                    <Button
                      label="Xóa trắng"
                      tone="ghost"
                      danger
                      compact
                      onPress={() => {
                        setJsonInput('');
                        setError('');
                      }}
                    />
                  )}
                </View>

                <TextInput
                  accessibilityLabel="Nội dung bản nhạc .json"
                  value={jsonInput}
                  onChangeText={setJsonInput}
                  placeholder="Dán nội dung tệp .json vào đây..."
                  placeholderTextColor={p.muted}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.jsonInput}
                />

                {error ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {stage === 'pdf-pages' && (
              <View style={styles.card}>
                <View style={styles.pdfToolbar}>
                  <Text style={styles.hint}>
                    Chọn 1 hoặc nhiều trang để nhận diện nối tiếp thành một bản nhạc hoàn chỉnh.
                  </Text>
                  <View style={styles.modeRow}>
                    <Button
                      label="Chọn tất cả"
                      compact
                      onPress={() => setSelectedPdfPages(pdfPages.map(pg => pg.pageNumber))}
                    />
                    <Button
                      label="Bỏ chọn"
                      tone="ghost"
                      compact
                      onPress={() => setSelectedPdfPages([])}
                    />
                  </View>
                </View>

                <View style={styles.pdfGrid}>
                  {pdfPages.map(page => {
                    const isSelected = selectedPdfPages.includes(page.pageNumber);
                    return (
                      <Pressable
                        key={page.pageNumber}
                        style={[styles.pdfCard, isSelected && styles.pdfCardSelected]}
                        onPress={() => togglePdfPage(page.pageNumber)}
                      >
                        <Image
                          source={{ uri: page.previewUri }}
                          style={styles.pdfThumb}
                          resizeMode="contain"
                        />
                        <View style={styles.pdfCheckRow}>
                          <View style={[styles.checkbox, isSelected && styles.checkboxChecked]}>
                            {isSelected && <Text style={styles.checkboxTick}>✓</Text>}
                          </View>
                          <Text style={[styles.pdfLabel, isSelected && styles.pdfLabelSelected]}>
                            Trang {page.pageNumber}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                {error ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {stage === 'review' && result && (
              <View style={styles.reviewStack}>
                <View style={styles.card}>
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
                        {keyLabel(result.score.key)} · {result.score.measures.length} ô ·{' '}
                        {result.score.verseCount} lời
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
                      <Text style={styles.warningHeading}>
                        Lưu ý cần kiểm tra ({result.warnings.length})
                      </Text>
                      {result.warnings.map((w, idx) => (
                        <Text key={idx} style={styles.warningText}>
                          • {w}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>

                <View style={styles.previewWrap}>
                  <ScoreSheet
                    score={result.score}
                    viewMode="system"
                    activeMeasure={0}
                    selectedEntry={null}
                    displaySettings={displaySettings}
                    readOnly
                  />
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {/* Pinned Bottom Action Bar (always reachable regardless of scroll length) */}
      {stage === 'paste-json' && (
        <View style={styles.bottomBar}>
          <View style={styles.bottomBarInner}>
            <Button
              label="‹ Quay lại"
              tone="ghost"
              compact
              onPress={() => {
                setError('');
                setStage('pick');
              }}
            />
            <Button
              label="Xem trước bản nhạc"
              tone="primary"
              compact
              onPress={handleParsePastedJson}
            />
          </View>
        </View>
      )}

      {stage === 'pdf-pages' && (
        <View style={styles.bottomBar}>
          <View style={styles.bottomBarInner}>
            <Button
              label="‹ Chọn nguồn khác"
              tone="ghost"
              compact
              onPress={() => {
                setError('');
                setStage('pick');
              }}
            />
            <Button
              label={
                selectedPdfPages.length > 0
                  ? `Nhận diện ${selectedPdfPages.length} trang`
                  : 'Chọn trang để nhận diện'
              }
              tone="primary"
              compact
              disabled={selectedPdfPages.length === 0}
              onPress={runSelectedPdfPagesScan}
            />
          </View>
        </View>
      )}

      {stage === 'review' && result && (
        <View style={styles.bottomBar}>
          <View style={styles.bottomBarInner}>
            <Button
              label="Chọn nguồn khác"
              tone="ghost"
              compact
              onPress={() => setStage('pick')}
            />
            <View style={styles.bottomCtaGroup}>
              {canAppendToActive && onAppendMeasures && (
                <Button
                  label="+ Nối vào bản hiện tại"
                  compact
                  onPress={() => {
                    onAppendMeasures(result.score);
                    handleExit();
                  }}
                />
              )}
              <Button
                label="Tạo bản nhạc mới"
                tone="primary"
                compact
                onPress={() => {
                  onCreateNew(result.score);
                  handleExit();
                }}
              />
            </View>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: 0,
    backgroundColor: p.background,
  },
  topBar: {
    backgroundColor: p.paper,
    borderBottomWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  topBarInner: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    color: p.ink,
    fontFamily: fonts.display,
    fontSize: 20,
  },
  topBarSpacer: {
    width: 68,
  },
  navActionBtn: {
    minWidth: 68,
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  navActionRight: {
    justifyContent: 'flex-end',
  },
  navActionText: {
    ...typeScale.body,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 28,
  },
  pageInner: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: p.paper,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: p.border,
  },
  reviewStack: {
    gap: 12,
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
  divider: {
    height: 1,
    backgroundColor: p.border,
    marginVertical: 4,
  },
  modeCard: {
    backgroundColor: p.input,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: p.border,
    gap: 8,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  downloadBanner: {
    backgroundColor: p.paper,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
    gap: 8,
  },
  downloadHint: {
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  progressWrap: {
    gap: 6,
  },
  progressTrack: {
    height: 8,
    backgroundColor: p.input,
    borderRadius: 99,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: p.border,
  },
  progressFill: {
    height: '100%',
    backgroundColor: p.accent,
    borderRadius: 99,
  },
  progressFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressLabel: {
    flex: 1,
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  actionGrid: {
    gap: 8,
  },
  jsonToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  jsonInput: {
    minHeight: 260,
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 10,
    padding: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    lineHeight: 18,
    color: p.ink,
    textAlignVertical: 'top',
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
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  loadingText: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  pdfToolbar: {
    gap: 8,
  },
  pdfGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pdfCard: {
    width: 148,
    backgroundColor: p.input,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: p.border,
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  pdfCardSelected: {
    borderColor: p.accent,
    backgroundColor: p.accentSoft,
  },
  pdfThumb: {
    width: 130,
    height: 166,
    backgroundColor: '#ffffff',
    borderRadius: 6,
  },
  pdfCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: p.muted,
    backgroundColor: p.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: p.accent,
    backgroundColor: p.accent,
  },
  checkboxTick: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  pdfLabel: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  pdfLabelSelected: {
    color: p.accent,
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
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
  },
  bottomBar: {
    backgroundColor: p.paper,
    borderTopWidth: 1,
    borderColor: '#cdd9ce',
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#123830',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 8,
  },
  bottomBarInner: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bottomCtaGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
