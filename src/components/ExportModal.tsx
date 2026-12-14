import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Score } from '../score';
import { keyLabel } from '../score';
import type { DisplaySettings } from '../services/displaySettings';
import {
  printScoreDirect,
  shareScorePdf,
  shareScoreTextFile,
} from '../services/exportService';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  visible: boolean;
  score: Score | null;
  displaySettings?: DisplaySettings;
  onClose: () => void;
};

const PRINT_BAR_CHOICES = [3, 4, 5, 6] as const;
type PrintBars = (typeof PRINT_BAR_CHOICES)[number];

export function ExportModal({ visible, score, displaySettings, onClose }: Props) {
  const [measuresPerSystem, setMeasuresPerSystem] = useState<PrintBars>(4);
  const [showChords, setShowChords] = useState(true);
  const [showLyrics, setShowLyrics] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!visible || !displaySettings) return;
    if (
      displaySettings.measuresPerRow === 3 ||
      displaySettings.measuresPerRow === 4 ||
      displaySettings.measuresPerRow === 5 ||
      displaySettings.measuresPerRow === 6
    ) {
      setMeasuresPerSystem(displaySettings.measuresPerRow);
    }
    setShowChords(displaySettings.showChords);
    setShowLyrics(displaySettings.showLyrics);
  }, [visible, displaySettings]);

  if (!score) return null;

  const activeScore = score;

  async function runAction(key: string, fn: () => Promise<void>, successMessage: string) {
    setFeedback(null);
    setBusyAction(key);
    try {
      await fn();
      setFeedback({ kind: 'ok', text: successMessage });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể xuất tệp lúc này. Vui lòng thử lại.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  const printOpts = {
    measuresPerRow: measuresPerSystem,
    showChords,
    showLyrics,
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Xuất & In bản nhạc</Text>
            <Button label="Đóng" tone="ghost" compact onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.summaryCard}>
              <Text numberOfLines={2} style={styles.scoreTitle}>
                {activeScore.title.trim() || 'Bản nhạc chưa đặt tên'}
              </Text>
              <Text style={styles.summaryMeta}>
                {keyLabel(activeScore.key)} · Nhịp {activeScore.meter} · {activeScore.measures.length} ô nhịp ·{' '}
                {activeScore.verseCount} lời
              </Text>
              {(activeScore.composer || activeScore.tempo) && (
                <Text style={styles.summarySub}>
                  {[activeScore.composer, activeScore.tempo].filter(Boolean).join(' · ')}
                </Text>
              )}
            </View>

            <View style={styles.section}>
              <Text style={styles.label}>Bố cục trang in A4 (.pdf)</Text>
              <View style={styles.row}>
                {PRINT_BAR_CHOICES.map(count => (
                  <Button
                    key={count}
                    label={`${count} ô / dòng`}
                    compact
                    selected={measuresPerSystem === count}
                    onPress={() => setMeasuresPerSystem(count)}
                  />
                ))}
              </View>
              <View style={styles.row}>
                <Button
                  label={showChords ? '✓ Hiện hợp âm' : 'Ẩn hợp âm'}
                  compact
                  selected={showChords}
                  onPress={() => setShowChords(v => !v)}
                />
                <Button
                  label={showLyrics ? '✓ Hiện lời bài hát' : 'Ẩn lời bài hát'}
                  compact
                  selected={showLyrics}
                  onPress={() => setShowLyrics(v => !v)}
                />
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.actionList}>
              <Button
                label={
                  busyAction === 'pdf'
                    ? 'Đang tạo tệp .pdf…'
                    : Platform.OS === 'web'
                      ? 'Mở bản in / Lưu tệp .pdf (A4)'
                      : 'Xuất & Chia sẻ tệp .pdf (A4)'
                }
                tone="primary"
                disabled={busyAction !== null}
                onPress={() =>
                  runAction(
                    'pdf',
                    () => shareScorePdf(activeScore, printOpts),
                    Platform.OS === 'web'
                      ? 'Đã mở cửa sổ in A4 — chọn “Lưu thành PDF” để tải tệp .pdf.'
                      : 'Đã tạo bản nhạc .pdf khổ A4.',
                  )
                }
              />

              {Platform.OS !== 'web' && (
                <Button
                  label={busyAction === 'print' ? 'Đang mở hộp thoại in…' : 'In bản nhạc trực tiếp'}
                  disabled={busyAction !== null}
                  onPress={() =>
                    runAction('print', () => printScoreDirect(activeScore, printOpts), 'Đã gửi bản nhạc tới máy in.')
                  }
                />
              )}

              <Button
                label={busyAction === 'xml' ? 'Đang tạo tệp .xml…' : 'Xuất tệp nhạc (.xml)'}
                disabled={busyAction !== null}
                onPress={() =>
                  runAction(
                    'xml',
                    () => shareScoreTextFile(activeScore, 'xml'),
                    'Đã xuất tệp nhạc .xml dùng được với phần mềm soạn nhạc khác.',
                  )
                }
              />

              <Button
                label={busyAction === 'json' ? 'Đang tạo tệp .json…' : 'Xuất tệp sao lưu (.json)'}
                tone="gold"
                disabled={busyAction !== null}
                onPress={() =>
                  runAction(
                    'json',
                    () => shareScoreTextFile(activeScore, 'json'),
                    'Đã xuất tệp sao lưu .json để lưu trữ hoặc chia sẻ.',
                  )
                }
              />
            </View>

            {busyAction && (
              <View style={styles.busyRow}>
                <ActivityIndicator size="small" color={p.accent} />
                <Text style={styles.busyText}>Đang chuẩn bị bản nhạc…</Text>
              </View>
            )}

            {feedback && (
              <View style={[styles.feedbackBox, feedback.kind === 'error' && styles.feedbackError]}>
                <Text style={[styles.feedbackText, feedback.kind === 'error' && styles.feedbackTextError]}>
                  {feedback.text}
                </Text>
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 56, 48, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '88%',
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
    paddingBottom: 4,
  },
  summaryCard: {
    backgroundColor: p.input,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: p.border,
    gap: 4,
  },
  scoreTitle: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
  },
  summaryMeta: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  summarySub: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  section: {
    gap: 8,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  divider: {
    height: 1,
    backgroundColor: p.border,
  },
  actionList: {
    gap: 8,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  busyText: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  feedbackBox: {
    backgroundColor: p.accentSoft,
    borderRadius: 10,
    padding: 10,
  },
  feedbackError: {
    backgroundColor: '#fcebec',
  },
  feedbackText: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
  feedbackTextError: {
    color: p.danger,
  },
});
