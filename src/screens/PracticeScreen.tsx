import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EarDifficulty,
  EarGameMode,
  EarQuestion,
  generateEarQuestion,
} from '../music/earTraining';
import type { PlaybackInstrument } from '../score';
import {
  playAccompanimentChord,
  playMelodyNote,
  warmUpAudio,
} from '../services/audioEngine';
import {
  AppIcon,
  AppleButton,
  GroupedSection,
  hapticLight,
  hapticSelect,
  hapticSuccess,
  hapticWarning,
  MAX_FONT_SCALE_CHROME,
  radii,
  SegmentedControl,
  spacing,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

const STATS_KEY = 'hymnsheet:ear-stats:v1';

type EarStats = {
  bestCombo: number;
  totalCorrect: number;
  totalAnswered: number;
};

const DEFAULT_STATS: EarStats = {
  bestCombo: 0,
  totalCorrect: 0,
  totalAnswered: 0,
};

const MODE_OPTIONS: readonly { value: EarGameMode; label: string }[] = [
  { value: 'note', label: 'Đoán nốt' },
  { value: 'chord', label: 'Hợp âm' },
  { value: 'interval', label: 'Quãng' },
];

const INST_OPTIONS: readonly { value: PlaybackInstrument; label: string }[] = [
  { value: 'piano', label: 'Piano' },
  { value: 'guitar', label: 'Guitar' },
];

const DIFF_OPTIONS: readonly { value: EarDifficulty; label: string }[] = [
  { value: 'basic', label: '7 nốt' },
  { value: 'advanced', label: '12 nốt' },
];

export function PracticeScreen({ onGoBack }: { onGoBack?: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<EarGameMode>('note');
  const [difficulty, setDifficulty] = useState<EarDifficulty>('basic');
  const [instrument, setInstrument] = useState<PlaybackInstrument>('piano');
  const [question, setQuestion] = useState<EarQuestion>(() =>
    generateEarQuestion('note', 'basic'),
  );
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [combo, setCombo] = useState(0);
  const [stats, setStats] = useState<EarStats>(DEFAULT_STATS);

  useEffect(() => {
    AsyncStorage.getItem(STATS_KEY)
      .then(raw => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<EarStats>;
        setStats({
          bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
          totalCorrect: typeof parsed.totalCorrect === 'number' ? parsed.totalCorrect : 0,
          totalAnswered: typeof parsed.totalAnswered === 'number' ? parsed.totalAnswered : 0,
        });
      })
      .catch(() => {});
  }, []);

  const persistStats = useCallback((next: EarStats) => {
    setStats(next);
    AsyncStorage.setItem(STATS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const playQuestionAudio = useCallback(
    (q: EarQuestion, inst: PlaybackInstrument) => {
      warmUpAudio(inst);
      if (q.mode === 'note') {
        playMelodyNote(q.midis[0], 0.86, inst, 1400, 0);
      } else if (q.mode === 'chord') {
        playAccompanimentChord(q.midis, 0.84, inst, 1900, inst === 'guitar' ? 32 : 22, 0);
      } else {
        // Interval: play root, then target, then softly together
        playMelodyNote(q.midis[0], 0.84, inst, 700, 0);
        playMelodyNote(q.midis[1], 0.86, inst, 900, 560);
      }
    },
    [],
  );

  function startNewQuestion(nextMode = mode, nextDiff = difficulty, autoPlay = true) {
    const q = generateEarQuestion(nextMode, nextDiff);
    setQuestion(q);
    setPickedId(null);
    if (autoPlay) {
      playQuestionAudio(q, instrument);
    }
  }

  function handleSelectOption(optId: string) {
    if (pickedId !== null) return;
    setPickedId(optId);
    const isCorrect = optId === question.answerId;
    const nextCombo = isCorrect ? combo + 1 : 0;
    setCombo(nextCombo);

    if (isCorrect) {
      hapticSuccess();
    } else {
      hapticWarning();
    }

    persistStats({
      bestCombo: Math.max(stats.bestCombo, nextCombo),
      totalCorrect: stats.totalCorrect + (isCorrect ? 1 : 0),
      totalAnswered: stats.totalAnswered + 1,
    });
  }

  const accuracy =
    stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;
  const answered = pickedId !== null;
  const isRight = answered && pickedId === question.answerId;

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      {onGoBack ? (
        <View
          style={[
            styles.navBar,
            {
              paddingTop: Platform.OS === 'ios' ? insets.top : spacing.xs,
              backgroundColor: colors.chromeBg,
              borderBottomColor: colors.separator,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              hapticLight();
              onGoBack();
            }}
            hitSlop={8}
            style={styles.backBtn}
            accessibilityRole="button"
          >
            <AppIcon name="back" size={20} color={colors.tint} weight="semibold" />
            <Text style={[styles.backText, { color: colors.tint }]}>Công cụ</Text>
          </Pressable>
          <Text style={[styles.navTitle, { color: colors.label }]} numberOfLines={1}>
            Luyện tai nghe
          </Text>
          <View style={styles.navRight}>
            <AppIcon name="flame" size={16} color={colors.tint} />
            <Text style={[styles.comboText, { color: colors.tint }]}>{combo}</Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: onGoBack
              ? spacing.lg
              : Platform.OS === 'ios'
                ? insets.top + spacing.sm
                : spacing.lg,
            paddingBottom: spacing.xxxl + 56,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header (only when standalone tab) */}
        {!onGoBack ? (
          <View style={styles.headerRow}>
            <View>
              <Text style={[styles.largeTitle, { color: colors.label }]} accessibilityRole="header">
                Luyện tập
              </Text>
              <Text style={[styles.headerSub, { color: colors.secondaryLabel }]}>
                Luyện tai nghe nhạc mỗi ngày
              </Text>
            </View>
            <View style={[styles.comboBadge, { backgroundColor: colors.tintSoft }]}>
              <AppIcon name="flame" size={16} color={colors.tint} />
              <Text style={[styles.comboText, { color: colors.tint }]}>{combo}</Text>
            </View>
          </View>
        ) : null}

        {/* Stats Strip */}
        <View style={[styles.statsCard, { backgroundColor: colors.surface }]}>
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.tint }]}>{stats.bestCombo}</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Kỷ lục chuỗi</Text>
          </View>
          <View style={[styles.statDiv, { backgroundColor: colors.separator }]} />
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.label }]}>{stats.totalCorrect}</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Câu đúng</Text>
          </View>
          <View style={[styles.statDiv, { backgroundColor: colors.separator }]} />
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.label }]}>{accuracy}%</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Chính xác</Text>
          </View>
        </View>

        {/* Mode & Instrument selectors */}
        <GroupedSection>
          <View style={styles.controlsPad}>
            <SegmentedControl
              options={MODE_OPTIONS}
              value={mode}
              onChange={next => {
                setMode(next);
                startNewQuestion(next, difficulty, true);
              }}
              testIDPrefix="practice-mode"
            />
            <View style={styles.subControlRow}>
              <View style={{ flex: 1 }}>
                <SegmentedControl
                  options={INST_OPTIONS}
                  value={instrument}
                  onChange={next => {
                    setInstrument(next);
                    playQuestionAudio(question, next);
                  }}
                />
              </View>
              {mode === 'note' ? (
                <View style={{ flex: 1.4 }}>
                  <SegmentedControl
                    options={DIFF_OPTIONS}
                    value={difficulty}
                    onChange={next => {
                      setDifficulty(next);
                      startNewQuestion(mode, next, true);
                    }}
                  />
                </View>
              ) : null}
            </View>
          </View>
        </GroupedSection>

        {/* Active Question Game Card */}
        <View style={[styles.gameCard, { backgroundColor: colors.surface }]}>
          <Text style={[styles.promptText, { color: colors.secondaryLabel }]}>
            {question.prompt}
          </Text>

          <Pressable
            testID="practice-listen-button"
            onPress={() => {
              hapticLight();
              playQuestionAudio(question, instrument);
            }}
            style={({ pressed }) => [
              styles.listenCircle,
              { backgroundColor: colors.tint },
              pressed && { opacity: 0.82, transform: [{ scale: 0.97 }] },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Nghe âm thanh câu hỏi"
          >
            <AppIcon name="volume" size={32} color={colors.onTint} />
            <Text style={[styles.listenText, { color: colors.onTint }]}>Nghe lại</Text>
          </Pressable>

          {/* 2x2 Answer Grid */}
          <View style={styles.answerGrid}>
            {question.options.map((opt, idx) => {
              const isSelected = pickedId === opt.id;
              const isAnswer = opt.id === question.answerId;

              let bg = colors.fillSecondary;
              let border = colors.separator;
              let labelCol = colors.label;

              if (answered) {
                if (isAnswer) {
                  bg = colors.tintSoft;
                  border = colors.tint;
                  labelCol = colors.tint;
                } else if (isSelected && !isAnswer) {
                  bg = colors.dangerSoft;
                  border = colors.danger;
                  labelCol = colors.danger;
                }
              }

              return (
                <Pressable
                  key={opt.id}
                  testID={`practice-opt-${idx}`}
                  disabled={answered}
                  onPress={() => {
                    hapticSelect();
                    handleSelectOption(opt.id);
                  }}
                  style={({ pressed }) => [
                    styles.answerBtn,
                    { backgroundColor: bg, borderColor: border },
                    pressed && !answered && { opacity: 0.72 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={opt.label}
                >
                  <Text
                    style={[styles.answerLabel, { color: labelCol }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                  >
                    {opt.label}
                  </Text>
                  {opt.sublabel ? (
                    <Text
                      style={[styles.answerSub, { color: colors.secondaryLabel }]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                    >
                      {opt.sublabel}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {/* Feedback & Next Button */}
          {answered ? (
            <View style={styles.feedbackRow}>
              <Text
                style={[
                  styles.feedbackText,
                  { color: isRight ? colors.tint : colors.danger },
                ]}
              >
                {isRight
                  ? `Chính xác! Chuỗi ${combo} câu đúng liên tiếp.`
                  : `Chưa đúng rồi — đáp án là "${
                      question.options.find(o => o.id === question.answerId)?.label ?? ''
                    }".`}
              </Text>
              <AppleButton
                testID="practice-next-button"
                label="Câu tiếp theo"
                icon="chevronRight"
                onPress={() => startNewQuestion(mode, difficulty, true)}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_MIN,
    minWidth: 84,
    gap: 2,
  },
  backText: {
    ...typeScale.body,
  },
  navTitle: {
    ...typeScale.headline,
    flex: 1,
    textAlign: 'center',
  },
  navRight: {
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingRight: spacing.sm,
    gap: 4,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  largeTitle: {
    ...typeScale.largeTitle,
  },
  headerSub: {
    ...typeScale.footnote,
    marginTop: 2,
  },
  comboBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radii.pill,
  },
  comboText: {
    ...typeScale.headline,
  },
  statsCard: {
    flexDirection: 'row',
    borderRadius: radii.card,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statVal: {
    ...typeScale.title3,
  },
  statLbl: {
    ...typeScale.caption1,
  },
  statDiv: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  controlsPad: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  subControlRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  gameCard: {
    borderRadius: radii.sheet,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.lg,
  },
  promptText: {
    ...typeScale.subheadline,
    textAlign: 'center',
  },
  listenCircle: {
    width: 108,
    height: 108,
    borderRadius: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  listenText: {
    ...typeScale.caption1,
    fontWeight: '600',
  },
  answerGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  answerBtn: {
    width: '48%',
    flexGrow: 1,
    minHeight: 62,
    borderRadius: radii.card,
    borderWidth: 1.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  answerLabel: {
    ...typeScale.headline,
    textAlign: 'center',
  },
  answerSub: {
    ...typeScale.caption1,
    textAlign: 'center',
  },
  feedbackRow: {
    width: '100%',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  feedbackText: {
    ...typeScale.subheadline,
    fontWeight: '600',
    textAlign: 'center',
  },
});
