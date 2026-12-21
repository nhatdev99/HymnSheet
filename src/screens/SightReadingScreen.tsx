import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, Line, Path } from 'react-native-svg';
import { playMelodyNote, warmUpAudio } from '../services/audioEngine';
import {
  AppIcon,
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

const SIGHT_STATS_KEY = 'hymnsheet:sight-stats:v1';

type SightLevel = 'staff' | 'ledger';

type SightNoteSpec = {
  /** Diatonic step relative to C4 = 0 (E4=2, F4=3, G4=4, A4=5, B4=6, C5=7, D5=8, E5=9, F5=10, G5=11, A5=12) */
  step: number;
  midi: number;
  solfege: string;
  letter: string;
  answerIndex: number; // 0..6 (C..B)
};

const ALL_SIGHT_NOTES: readonly SightNoteSpec[] = [
  { step: 0, midi: 60, solfege: 'Đô', letter: 'C', answerIndex: 0 },
  { step: 1, midi: 62, solfege: 'Rê', letter: 'D', answerIndex: 1 },
  { step: 2, midi: 64, solfege: 'Mi', letter: 'E', answerIndex: 2 },
  { step: 3, midi: 65, solfege: 'Fa', letter: 'F', answerIndex: 3 },
  { step: 4, midi: 67, solfege: 'Sol', letter: 'G', answerIndex: 4 },
  { step: 5, midi: 69, solfege: 'La', letter: 'A', answerIndex: 5 },
  { step: 6, midi: 71, solfege: 'Si', letter: 'B', answerIndex: 6 },
  { step: 7, midi: 72, solfege: 'Đô', letter: 'C', answerIndex: 0 },
  { step: 8, midi: 74, solfege: 'Rê', letter: 'D', answerIndex: 1 },
  { step: 9, midi: 76, solfege: 'Mi', letter: 'E', answerIndex: 2 },
  { step: 10, midi: 77, solfege: 'Fa', letter: 'F', answerIndex: 3 },
  { step: 11, midi: 79, solfege: 'Sol', letter: 'G', answerIndex: 4 },
  { step: 12, midi: 81, solfege: 'La', letter: 'A', answerIndex: 5 },
];

const ANSWERS = [
  { index: 0, solfege: 'Đô', letter: 'C' },
  { index: 1, solfege: 'Rê', letter: 'D' },
  { index: 2, solfege: 'Mi', letter: 'E' },
  { index: 3, solfege: 'Fa', letter: 'F' },
  { index: 4, solfege: 'Sol', letter: 'G' },
  { index: 5, solfege: 'La', letter: 'A' },
  { index: 6, solfege: 'Si', letter: 'B' },
] as const;

const LEVEL_OPTIONS: readonly { value: SightLevel; label: string }[] = [
  { value: 'staff', label: 'Trong khuông' },
  { value: 'ledger', label: 'Có dòng phụ' },
];

function pickSightNote(level: SightLevel, prevStep?: number): SightNoteSpec {
  const pool =
    level === 'staff'
      ? ALL_SIGHT_NOTES.filter(n => n.step >= 2 && n.step <= 10)
      : ALL_SIGHT_NOTES;
  const filtered = pool.filter(n => n.step !== prevStep);
  const src = filtered.length > 0 ? filtered : pool;
  return src[Math.floor(Math.random() * src.length)];
}

/**
 * Pure SVG Treble Staff displaying one crisp note with automatic ledger lines.
 * Zero font dependencies, never clips on iOS/Web.
 */
function TrebleNoteCardSvg({
  step,
  lineColor,
  noteColor,
}: {
  step: number;
  lineColor: string;
  noteColor: string;
}) {
  const w = 260;
  const h = 148;
  const lineGap = 14;
  // Bottom staff line is E4 (step = 2) at y = 100
  const bottomLineY = 100;
  const stepToY = (s: number) => bottomLineY - (s - 2) * (lineGap / 2);

  const noteX = 152;
  const noteY = stepToY(step);
  const stemUp = step < 6; // below B4 stem goes up

  const ledgerSteps: number[] = [];
  if (step <= 0) ledgerSteps.push(0); // Middle C (C4)
  if (step >= 12) ledgerSteps.push(12); // A5

  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {/* 5 Staff lines (E4, G4, B4, D5, F5 -> steps 2, 4, 6, 8, 10) */}
      {[2, 4, 6, 8, 10].map(s => (
        <Line
          key={`l-${s}`}
          x1={22}
          y1={stepToY(s)}
          x2={w - 22}
          y2={stepToY(s)}
          stroke={lineColor}
          strokeWidth={1.3}
          strokeOpacity={0.75}
        />
      ))}

      {/* Stylized G-clef SVG path */}
      <Path
        d="M66 106 C54 106 49 95 54 86 C59 77 72 78 73 89 C74 98 66 104 59 101 C52 97 54 85 63 72 L67 34 C68 25 60 22 57 30 C54 39 59 54 63 72 L65 114 C65 121 57 124 53 119"
        fill="none"
        stroke={lineColor}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Ledger lines */}
      {ledgerSteps.map(ls => (
        <Line
          key={`lg-${ls}`}
          x1={noteX - 18}
          y1={stepToY(ls)}
          x2={noteX + 18}
          y2={stepToY(ls)}
          stroke={lineColor}
          strokeWidth={1.5}
        />
      ))}

      {/* Notehead */}
      <Ellipse
        cx={noteX}
        cy={noteY}
        rx={9.2}
        ry={6.6}
        transform={`rotate(-18 ${noteX} ${noteY})`}
        fill={noteColor}
      />

      {/* Stem */}
      <Line
        x1={stemUp ? noteX + 8.2 : noteX - 8.2}
        y1={noteY}
        x2={stemUp ? noteX + 8.2 : noteX - 8.2}
        y2={stemUp ? noteY - 40 : noteY + 40}
        stroke={noteColor}
        strokeWidth={2.1}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SightReadingScreen({ onGoBack }: { onGoBack: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [level, setLevel] = useState<SightLevel>('staff');
  const [current, setCurrent] = useState<SightNoteSpec>(() => pickSightNote('staff'));
  const [feedback, setFeedback] = useState<{ picked: number; correct: boolean } | null>(null);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [totalCorrect, setTotalCorrect] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);

  useEffect(() => {
    warmUpAudio('piano');
    AsyncStorage.getItem(SIGHT_STATS_KEY)
      .then(raw => {
        if (!raw) return;
        const p = JSON.parse(raw) as { bestCombo?: number; totalCorrect?: number; totalAnswered?: number };
        if (typeof p.bestCombo === 'number') setBestCombo(p.bestCombo);
        if (typeof p.totalCorrect === 'number') setTotalCorrect(p.totalCorrect);
        if (typeof p.totalAnswered === 'number') setTotalAnswered(p.totalAnswered);
      })
      .catch(() => {});
  }, []);

  function saveStats(bc: number, tc: number, ta: number) {
    setBestCombo(bc);
    setTotalCorrect(tc);
    setTotalAnswered(ta);
    AsyncStorage.setItem(
      SIGHT_STATS_KEY,
      JSON.stringify({ bestCombo: bc, totalCorrect: tc, totalAnswered: ta }),
    ).catch(() => {});
  }

  function handleAnswer(ansIdx: number) {
    if (feedback) return;
    const isRight = ansIdx === current.answerIndex;
    playMelodyNote(current.midi, 0.85, 'piano', 900, 0);

    const nextCombo = isRight ? combo + 1 : 0;
    setCombo(nextCombo);
    setFeedback({ picked: ansIdx, correct: isRight });

    if (isRight) hapticSuccess();
    else hapticWarning();

    saveStats(
      Math.max(bestCombo, nextCombo),
      totalCorrect + (isRight ? 1 : 0),
      totalAnswered + 1,
    );

    setTimeout(() => {
      setFeedback(null);
      setCurrent(prev => pickSightNote(level, prev.step));
    }, isRight ? 650 : 1200);
  }

  const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  return (
    <View style={[styles.root, { backgroundColor: colors.groupedBg }]}>
      {/* Apple NavBar */}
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
          Đọc nốt nhanh
        </Text>
        <View style={styles.comboRight}>
          <AppIcon name="flame" size={16} color={colors.tint} />
          <Text style={[styles.comboVal, { color: colors.tint }]}>{combo}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Stats */}
        <View style={[styles.statsCard, { backgroundColor: colors.surface }]}>
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.tint }]}>{bestCombo}</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Kỷ lục</Text>
          </View>
          <View style={[styles.statDiv, { backgroundColor: colors.separator }]} />
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.label }]}>{totalCorrect}</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Câu đúng</Text>
          </View>
          <View style={[styles.statDiv, { backgroundColor: colors.separator }]} />
          <View style={styles.statCell}>
            <Text style={[styles.statVal, { color: colors.label }]}>{accuracy}%</Text>
            <Text style={[styles.statLbl, { color: colors.secondaryLabel }]}>Chính xác</Text>
          </View>
        </View>

        {/* Level picker */}
        <GroupedSection>
          <View style={styles.segPad}>
            <SegmentedControl
              options={LEVEL_OPTIONS}
              value={level}
              onChange={next => {
                setLevel(next);
                setFeedback(null);
                setCurrent(pickSightNote(next));
              }}
            />
          </View>
        </GroupedSection>

        {/* Staff card */}
        <View style={[styles.staffCard, { backgroundColor: colors.surface }]}>
          <TrebleNoteCardSvg
            step={current.step}
            lineColor={colors.label}
            noteColor={
              feedback
                ? feedback.correct
                  ? colors.tint
                  : colors.danger
                : colors.label
            }
          />
          <Text
            style={[
              styles.staffCaption,
              {
                color: feedback
                  ? feedback.correct
                    ? colors.tint
                    : colors.danger
                  : colors.secondaryLabel,
              },
            ]}
          >
            {feedback
              ? feedback.correct
                ? `Chính xác! ${current.solfege} (${current.letter})`
                : `Đáp án đúng là ${current.solfege} (${current.letter})`
              : 'Chọn đúng tên nốt nhạc trên khuông'}
          </Text>
        </View>

        {/* 7 Answer Buttons (Đô..Si) */}
        <View style={styles.answerGrid}>
          {ANSWERS.map(ans => {
            const isAnswer = ans.index === current.answerIndex;
            const isPicked = feedback?.picked === ans.index;
            let bg = colors.surface;
            let border = colors.separator;
            let fg = colors.label;

            if (feedback) {
              if (isAnswer) {
                bg = colors.tintSoft;
                border = colors.tint;
                fg = colors.tint;
              } else if (isPicked && !isAnswer) {
                bg = colors.dangerSoft;
                border = colors.danger;
                fg = colors.danger;
              }
            }

            return (
              <Pressable
                key={ans.index}
                testID={`sight-ans-${ans.letter}`}
                disabled={Boolean(feedback)}
                onPress={() => {
                  hapticSelect();
                  handleAnswer(ans.index);
                }}
                style={({ pressed }) => [
                  styles.ansBtn,
                  { backgroundColor: bg, borderColor: border },
                  pressed && !feedback && { opacity: 0.72 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${ans.solfege} ${ans.letter}`}
              >
                <Text
                  style={[styles.ansSolfege, { color: fg }]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {ans.solfege}
                </Text>
                <Text
                  style={[styles.ansLetter, { color: colors.secondaryLabel }]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
                >
                  {ans.letter}
                </Text>
              </Pressable>
            );
          })}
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
  comboRight: {
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingRight: spacing.sm,
    gap: 4,
  },
  comboVal: {
    ...typeScale.headline,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: spacing.xxxl,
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
  segPad: {
    padding: spacing.sm,
  },
  staffCard: {
    borderRadius: radii.sheet,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  staffCaption: {
    ...typeScale.subheadline,
    fontWeight: '600',
  },
  answerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  ansBtn: {
    width: '23%',
    minWidth: 78,
    minHeight: 62,
    borderRadius: radii.card,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  ansSolfege: {
    ...typeScale.headline,
  },
  ansLetter: {
    ...typeScale.caption1,
  },
});
