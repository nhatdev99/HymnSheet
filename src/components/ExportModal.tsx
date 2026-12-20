import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { exportScoreToChordSheetText } from '../music/chordSheetExport';
import type { Score } from '../score';
import { keyLabel } from '../score';
import type { DisplaySettings } from '../services/displaySettings';
import {
  printScoreDirect,
  shareScorePdf,
  shareScoreTextFile,
} from '../services/exportService';
import {
  AppleToggle,
  GroupedSection,
  ListRow,
  SegmentedControl,
  Sheet,
  spacing,
  typeScale,
  uiFonts,
  useAppTheme,
} from '../ui';

type Props = {
  visible: boolean;
  score: Score | null;
  displaySettings?: DisplaySettings;
  onClose: () => void;
};

const PRINT_BAR_OPTIONS = [
  { value: 3, label: '3 ô' },
  { value: 4, label: '4 ô' },
  { value: 5, label: '5 ô' },
  { value: 6, label: '6 ô' },
] as const;

type PrintBars = (typeof PRINT_BAR_OPTIONS)[number]['value'];

export function ExportModal({ visible, score, displaySettings, onClose }: Props) {
  const { colors } = useAppTheme();
  const [measuresPerSystem, setMeasuresPerSystem] = useState<PrintBars>(4);
  const [showChords, setShowChords] = useState(true);
  const [showLyrics, setShowLyrics] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!visible) {
      setFeedback(null);
      return;
    }
    if (!displaySettings) return;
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
        text:
          err instanceof Error
            ? err.message
            : 'Không thể xuất tệp lúc này. Vui lòng thử lại.',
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
    <Sheet visible={visible} onClose={onClose} title="Xuất & In bản nhạc" doneLabel="Xong">
      <GroupedSection>
        <View style={styles.summaryBox}>
          <Text numberOfLines={2} style={[styles.scoreTitle, { color: colors.label }]}>
            {activeScore.title.trim() || 'Bản nhạc chưa đặt tên'}
          </Text>
          <Text style={[styles.summaryMeta, { color: colors.secondaryLabel }]}>
            {keyLabel(activeScore.key)} · Nhịp {activeScore.meter} · {activeScore.measures.length}{' '}
            ô nhịp · {activeScore.verseCount} lời
          </Text>
        </View>
      </GroupedSection>

      <GroupedSection title="Bố cục trang in">
        <View
          style={[
            styles.segmentPad,
            { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
          ]}
        >
          <Text style={[styles.subLabel, { color: colors.secondaryLabel }]}>
            Số ô nhịp mỗi dòng
          </Text>
          <SegmentedControl
            options={PRINT_BAR_OPTIONS}
            value={measuresPerSystem}
            onChange={setMeasuresPerSystem}
          />
        </View>
        <ListRow
          title="Hiện hợp âm"
          trailing={<AppleToggle value={showChords} onValueChange={setShowChords} />}
        />
        <ListRow
          title="Hiện lời bài hát"
          isLast
          trailing={<AppleToggle value={showLyrics} onValueChange={setShowLyrics} />}
        />
      </GroupedSection>

      <GroupedSection title="Định dạng xuất">
        <ListRow
          title="Xuất bản in (.pdf)"
          subtitle="Bố cục sắc nét, sẵn sàng chia sẻ hoặc in"
          icon="page"
          chevron
          trailing={busyAction === 'pdf' ? <ActivityIndicator color={colors.tint} /> : null}
          onPress={() =>
            runAction(
              'pdf',
              () => shareScorePdf(activeScore, printOpts),
              'Đã tạo tệp PDF thành công.',
            )
          }
        />
        <ListRow
          title={Platform.OS === 'web' ? 'Mở hộp thoại in' : 'In trực tiếp'}
          subtitle="Gửi bản nhạc thẳng tới máy in"
          icon="share"
          chevron
          trailing={busyAction === 'print' ? <ActivityIndicator color={colors.tint} /> : null}
          onPress={() =>
            runAction(
              'print',
              () => printScoreDirect(activeScore, printOpts),
              'Đã gửi lệnh in bản nhạc.',
            )
          }
        />
        <ListRow
          title="Tệp nhạc chuẩn (.xml)"
          subtitle="Mở được trên MuseScore, Finale, Sibelius"
          icon="musicNotes"
          chevron
          trailing={busyAction === 'xml' ? <ActivityIndicator color={colors.tint} /> : null}
          onPress={() =>
            runAction(
              'xml',
              () => shareScoreTextFile(activeScore, 'xml'),
              'Đã xuất tệp nhạc (.xml).',
            )
          }
        />
        <ListRow
          title="Lời & hợp âm dạng văn bản"
          subtitle="Chia sẻ nhanh qua Zalo, Tin nhắn cho người hát"
          icon="lyrics"
          chevron
          trailing={busyAction === 'text' ? <ActivityIndicator color={colors.tint} /> : null}
          onPress={() =>
            runAction(
              'text',
              async () => {
                const txt = exportScoreToChordSheetText(activeScore);
                if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
                  await navigator.clipboard.writeText(txt);
                } else {
                  await Share.share({ message: txt, title: activeScore.title.trim() || 'HymnSheet' });
                }
              },
              Platform.OS === 'web'
                ? 'Đã sao chép lời & hợp âm vào bộ nhớ tạm.'
                : 'Đã mở bảng chia sẻ lời & hợp âm.',
            )
          }
        />
        <ListRow
          title="Tệp sao lưu (.json)"
          subtitle="Lưu giữ đầy đủ dữ liệu để khôi phục lại trên HymnSheet"
          icon="folder"
          chevron
          isLast
          trailing={busyAction === 'json' ? <ActivityIndicator color={colors.tint} /> : null}
          onPress={() =>
            runAction(
              'json',
              () => shareScoreTextFile(activeScore, 'json'),
              'Đã xuất tệp sao lưu (.json).',
            )
          }
        />
      </GroupedSection>

      {feedback ? (
        <Text
          style={[
            styles.feedback,
            { color: feedback.kind === 'error' ? colors.danger : colors.tint },
          ]}
        >
          {feedback.text}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summaryBox: {
    padding: spacing.lg,
    gap: 4,
  },
  scoreTitle: {
    fontFamily: uiFonts.songTitle,
    fontSize: 19,
    lineHeight: 24,
  },
  summaryMeta: {
    ...typeScale.footnote,
  },
  segmentPad: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  subLabel: {
    ...typeScale.footnote,
    fontWeight: '500',
    paddingHorizontal: spacing.xs,
  },
  feedback: {
    ...typeScale.footnote,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
});
