import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, Line, Path } from 'react-native-svg';
import {
  Accidental,
  BaseDuration,
  canDotDuration,
  ChordDensity,
  ChordStyle,
  Entry,
  Score,
  suggestChordsForMeasure,
} from '../score';
import {
  AppIcon,
  AppIconName,
  hapticSelect,
  MAX_FONT_SCALE_CHROME,
  radii,
  spacing,
  TOUCH_MIN,
  typeScale,
  useAppTheme,
} from '../ui';

export type EditorModeTab = 'notes' | 'lyrics' | 'chords' | 'symbols';

function NoteDurationSvg({
  duration,
  color,
}: {
  duration: 8 | 4 | 2;
  color: string;
}) {
  const isHalf = duration === 8;
  const hasFlag = duration === 2;
  return (
    <Svg width={22} height={24} viewBox="0 0 22 24">
      <Ellipse
        cx={8.5}
        cy={18}
        rx={4.6}
        ry={3.2}
        transform="rotate(-20 8.5 18)"
        fill={isHalf ? 'none' : color}
        stroke={color}
        strokeWidth={isHalf ? 1.8 : 0.8}
      />
      <Line
        x1={12.6}
        y1={17}
        x2={12.6}
        y2={4}
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      {hasFlag ? (
        <Path
          d="M12.6 4.2 C16.4 5.8 18.6 8.8 17.4 12.8"
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      ) : null}
    </Svg>
  );
}

type Props = {
  score: Score;
  measureIndex: number;
  entryIndex: number | null;
  selected?: Entry;
  activeTab: EditorModeTab;
  duration: BaseDuration;
  dotted: boolean;
  accidental: Accidental;
  activeVerse: number;
  chordStyle: ChordStyle;
  chordDensity: ChordDensity;
  musicFont: string;
  onChangeTab: (tab: EditorModeTab) => void;
  onOpenMoreSheet: () => void;
  onChooseDuration: (d: BaseDuration) => void;
  onToggleDotted: () => void;
  onCycleAccidental: () => void;
  onDeleteEntry: () => void;
  onChangeActiveVerse: (v: number) => void;
  onStepLyricNote: (delta: -1 | 1) => void;
  onQuickApplyChord: (symbol: string | undefined) => void;
  onQuickToggleSymbol: (kind: 'slur' | 'fermata' | 'accent' | 'staccato' | 'breath') => void;
};

const TABS: readonly { id: EditorModeTab; label: string; icon: AppIconName }[] = [
  { id: 'notes', label: 'Nốt', icon: 'musicNote' },
  { id: 'lyrics', label: 'Lời', icon: 'lyrics' },
  { id: 'chords', label: 'Hợp âm', icon: 'chords' },
  { id: 'symbols', label: 'Ký hiệu', icon: 'symbols' },
];

/**
 * Fixed Apple HIG Editor Toolbar:
 * - Row 1: At most 7 evenly spaced 44pt buttons (zero horizontal scrolling!)
 * - Row 2: 4 mode tabs with SF Symbols & crisp labels
 */
export const EditorToolbar = React.memo(function EditorToolbar({
  score,
  measureIndex,
  entryIndex,
  selected,
  activeTab,
  duration,
  dotted,
  accidental,
  activeVerse,
  chordStyle,
  chordDensity,
  onChangeTab,
  onOpenMoreSheet,
  onChooseDuration,
  onToggleDotted,
  onCycleAccidental,
  onDeleteEntry,
  onChangeActiveVerse,
  onStepLyricNote,
  onQuickApplyChord,
  onQuickToggleSymbol,
}: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const activeDuration = selected ? selected.duration : duration;
  const activeDotted = selected ? Boolean(selected.dotted) : dotted;
  const activeAccidental: Accidental = selected?.pitch ? selected.pitch.alter : accidental;
  const dotAllowed = canDotDuration(activeDuration);
  const hasPitch = Boolean(selected?.pitch);

  const quickChords = React.useMemo(() => {
    if (activeTab !== 'chords') return [];
    return suggestChordsForMeasure(
      score,
      measureIndex,
      chordStyle,
      chordDensity,
      entryIndex,
    )
      .map(c => c.symbol)
      .slice(0, 4);
  }, [activeTab, score, measureIndex, chordStyle, chordDensity, entryIndex]);

  function renderToolButton(opts: {
    key: string;
    label: string;
    glyph?: string;
    noteIcon?: 8 | 4 | 2;
    icon?: AppIconName;
    active?: boolean;
    destructive?: boolean;
    disabled?: boolean;
    testID?: string;
    onPress: () => void;
  }) {
    const bg = opts.active
      ? colors.tint
      : opts.destructive
        ? colors.dangerSoft
        : colors.fillSecondary;
    const fg = opts.active
      ? colors.onTint
      : opts.destructive
        ? colors.danger
        : colors.label;

    return (
      <Pressable
        key={opts.key}
        testID={opts.testID}
        disabled={opts.disabled}
        onPress={() => {
          hapticSelect();
          opts.onPress();
        }}
        style={({ pressed }) => [
          styles.toolBtn,
          { backgroundColor: bg },
          pressed && !opts.disabled && { opacity: 0.72 },
          opts.disabled && { opacity: 0.35 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={opts.label}
        accessibilityState={{ selected: Boolean(opts.active), disabled: Boolean(opts.disabled) }}
      >
        {opts.noteIcon ? (
          <NoteDurationSvg duration={opts.noteIcon} color={fg} />
        ) : opts.icon ? (
          <AppIcon name={opts.icon} size={18} color={fg} />
        ) : opts.glyph ? (
          <Text
            style={[styles.glyphText, { color: fg }]}
            maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
          >
            {opts.glyph}
          </Text>
        ) : (
          <Text
            style={[styles.toolLabel, { color: fg }]}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
          >
            {opts.label}
          </Text>
        )}
      </Pressable>
    );
  }

  function renderContextRow() {
    if (activeTab === 'notes') {
      const accGlyph = activeAccidental === 1 ? '♯' : activeAccidental === -1 ? '♭' : '♮';
      return (
        <>
          {renderToolButton({
            key: 'dur-8',
            label: 'Nốt trắng',
            noteIcon: 8,
            active: activeDuration === 8,
            onPress: () => onChooseDuration(8),
          })}
          {renderToolButton({
            key: 'dur-4',
            label: 'Nốt đen',
            noteIcon: 4,
            active: activeDuration === 4,
            onPress: () => onChooseDuration(4),
          })}
          {renderToolButton({
            key: 'dur-2',
            label: 'Móc đơn',
            noteIcon: 2,
            active: activeDuration === 2,
            onPress: () => onChooseDuration(2),
          })}
          {renderToolButton({
            key: 'dot',
            label: 'Chấm dôi',
            glyph: '•',
            active: activeDotted && dotAllowed,
            disabled: !dotAllowed,
            onPress: onToggleDotted,
          })}
          {renderToolButton({
            key: 'acc',
            label: 'Dấu hóa',
            glyph: accGlyph,
            active: activeAccidental !== 0,
            onPress: onCycleAccidental,
          })}
          {renderToolButton({
            key: 'del',
            label: 'Xóa nốt',
            icon: 'trash',
            destructive: entryIndex !== null,
            disabled: entryIndex === null,
            onPress: onDeleteEntry,
          })}
          {renderToolButton({
            key: 'more-notes',
            label: 'Thêm công cụ nốt',
            icon: 'sliders',
            testID: 'editor-more-tools',
            onPress: onOpenMoreSheet,
          })}
        </>
      );
    }

    if (activeTab === 'lyrics') {
      const verses = Array.from({ length: Math.min(3, Math.max(1, score.verseCount)) }, (_, i) => i);
      return (
        <>
          {verses.map(v =>
            renderToolButton({
              key: `v-${v}`,
              label: `Lời ${v + 1}`,
              active: activeVerse === v,
              onPress: () => onChangeActiveVerse(v),
            }),
          )}
          {renderToolButton({
            key: 'prev-note',
            label: 'Nốt trước',
            icon: 'back',
            onPress: () => onStepLyricNote(-1),
          })}
          {renderToolButton({
            key: 'next-note',
            label: 'Nốt sau',
            icon: 'chevronRight',
            onPress: () => onStepLyricNote(1),
          })}
          {renderToolButton({
            key: 'edit-lyrics',
            label: 'Nhập lời',
            icon: 'edit',
            active: true,
            testID: 'editor-more-tools',
            onPress: onOpenMoreSheet,
          })}
        </>
      );
    }

    if (activeTab === 'chords') {
      return (
        <>
          {quickChords.map(sym =>
            renderToolButton({
              key: `ch-${sym}`,
              label: sym,
              active: selected?.chord === sym,
              onPress: () => onQuickApplyChord(sym),
            }),
          )}
          {renderToolButton({
            key: 'ch-clear',
            label: 'Xóa hợp âm',
            icon: 'trash',
            destructive: Boolean(selected?.chord),
            disabled: !selected?.chord,
            onPress: () => onQuickApplyChord(undefined),
          })}
          {renderToolButton({
            key: 'ch-more',
            label: 'Thêm hợp âm',
            icon: 'sparkles',
            testID: 'editor-more-tools',
            onPress: onOpenMoreSheet,
          })}
        </>
      );
    }

    // symbols
    return (
      <>
        {renderToolButton({
          key: 'sym-slur',
          label: 'Luyến',
          active: selected?.slur === 'start',
          disabled: !hasPitch,
          onPress: () => onQuickToggleSymbol('slur'),
        })}
        {renderToolButton({
          key: 'sym-fermata',
          label: 'Ngân',
          active: Boolean(selected?.fermata),
          disabled: entryIndex === null,
          onPress: () => onQuickToggleSymbol('fermata'),
        })}
        {renderToolButton({
          key: 'sym-accent',
          label: 'Nhấn',
          active: selected?.articulation === 'accent',
          disabled: !hasPitch,
          onPress: () => onQuickToggleSymbol('accent'),
        })}
        {renderToolButton({
          key: 'sym-stacc',
          label: 'Ngắt',
          active: selected?.articulation === 'staccato',
          disabled: !hasPitch,
          onPress: () => onQuickToggleSymbol('staccato'),
        })}
        {renderToolButton({
          key: 'sym-breath',
          label: 'Hơi',
          active: selected?.breathAfter === 'breath',
          disabled: entryIndex === null,
          onPress: () => onQuickToggleSymbol('breath'),
        })}
        {renderToolButton({
          key: 'sym-more',
          label: 'Thêm ký hiệu',
          icon: 'sliders',
          testID: 'editor-more-tools',
          onPress: onOpenMoreSheet,
        })}
      </>
    );
  }

  return (
    <View
      style={[
        styles.dock,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.separator,
          paddingBottom: Math.max(insets.bottom, spacing.sm),
        },
      ]}
    >
      {/* Row 1: Fixed contextual tools (<= 7 buttons, NO horizontal scroll) */}
      <View style={styles.contextRow}>{renderContextRow()}</View>

      {/* Row 2: 4 mode tabs */}
      <View style={[styles.tabRow, { borderTopColor: colors.separator }]}>
        {TABS.map(tab => {
          const active = activeTab === tab.id;
          const color = active ? colors.tint : colors.secondaryLabel;
          return (
            <Pressable
              key={tab.id}
              testID={`editor-tab-${tab.id}`}
              onPress={() => {
                hapticSelect();
                onChangeTab(tab.id);
              }}
              style={styles.tabBtn}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
            >
              <AppIcon
                name={tab.icon}
                size={20}
                color={color}
                weight={active ? 'semibold' : 'regular'}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color, fontWeight: active ? '600' : '500' },
                ]}
                maxFontSizeMultiplier={MAX_FONT_SCALE_CHROME}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  dock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    gap: 6,
  },
  toolBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  glyphText: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '600',
  },
  toolLabel: {
    ...typeScale.footnote,
    fontWeight: '600',
  },
  tabRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.xs,
  },
  tabBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    ...typeScale.caption2,
  },
});
