import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  applySuggestedChords,
  ChordDensity,
  ChordStyle,
  LETTERS,
  normalizeChordSymbol,
  Score,
  suggestChordsForMeasure,
} from '../score';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

const QUALITIES = [
  { id: '', label: 'Maj' },
  { id: 'm', label: 'm' },
  { id: '7', label: '7' },
  { id: 'maj7', label: 'maj7' },
  { id: 'm7', label: 'm7' },
  { id: '9', label: '9' },
  { id: 'm9', label: 'm9' },
  { id: 'add9', label: 'add9' },
  { id: 'sus4', label: 'sus4' },
  { id: 'sus2', label: 'sus2' },
  { id: 'dim', label: 'dim' },
  { id: 'dim7', label: 'dim7' },
  { id: 'aug', label: 'aug' },
] as const;

type Props = {
  score: Score;
  measureIndex: number;
  entryIndex: number | null;
  onChangeScore: (next: Score) => void;
};

export function ChordPanel({ score, measureIndex, entryIndex, onChangeScore }: Props) {
  const [style, setStyle] = useState<ChordStyle>('basic');
  const [density, setDensity] = useState<ChordDensity>('1-per-bar');
  const [customChord, setCustomChord] = useState('');
  const [root, setRoot] = useState('C');
  const [rootAcc, setRootAcc] = useState<'' | '#' | 'b'>('');
  const [quality, setQuality] = useState('');
  const [bass, setBass] = useState('');
  const [feedback, setFeedback] = useState('');

  const measure = score.measures[measureIndex];
  const targetEntryIndex = entryIndex !== null ? entryIndex : measure?.entries.length ? 0 : null;
  const targetEntry = targetEntryIndex !== null ? measure?.entries[targetEntryIndex] : undefined;

  const measureSuggestions = useMemo(
    () => suggestChordsForMeasure(score, measureIndex, style, density),
    [score, measureIndex, style, density],
  );

  function setChordAtTarget(symbol: string | undefined) {
    if (targetEntryIndex === null || !measure) {
      setFeedback('Ô nhịp này chưa có nốt nào. Hãy thêm ít nhất 1 nốt trước khi gắn hợp âm.');
      return;
    }
    const normalized = symbol ? normalizeChordSymbol(symbol) : undefined;
    const nextScore: Score = {
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx !== measureIndex
          ? m
          : {
              ...m,
              entries: m.entries.map((entry, eIdx) =>
                eIdx !== targetEntryIndex ? entry : { ...entry, chord: normalized },
              ),
            },
      ),
      updatedAt: Date.now(),
    };
    onChangeScore(nextScore);
    setFeedback(
      normalized
        ? `Đã gắn hợp âm ${normalized} tại ô ${measureIndex + 1}.`
        : `Đã xóa hợp âm tại ô ${measureIndex + 1}.`,
    );
  }

  function runAutoSuggest(overwriteExisting: boolean, onlyCurrentMeasure = false) {
    const result = applySuggestedChords(score, {
      style,
      density,
      overwriteExisting,
      onlyMeasureIndex: onlyCurrentMeasure ? measureIndex : undefined,
    });
    onChangeScore(result.score);
    if (result.appliedCount === 0 && result.skippedCount > 0) {
      setFeedback(
        `Đã giữ nguyên ${result.skippedCount} hợp âm hiện có. Bấm “Gợi ý lại toàn bộ (ghi đè)” nếu muốn thay thế.`,
      );
    } else if (result.appliedCount === 0) {
      setFeedback('Chưa có giai điệu để phân tích hợp âm. Hãy nhập vài nốt nhạc trước.');
    } else {
      const skippedText = result.skippedCount > 0 ? ` (giữ nguyên ${result.skippedCount} ô đã có sẵn)` : '';
      setFeedback(`Đã gợi ý ${result.appliedCount} hợp âm${skippedText}.`);
    }
  }

  function clearAllChords() {
    onChangeScore({
      ...score,
      measures: score.measures.map(m => ({
        ...m,
        entries: m.entries.map(e => (e.chord ? { ...e, chord: undefined } : e)),
      })),
      updatedAt: Date.now(),
    });
    setFeedback('Đã xóa toàn bộ hợp âm trên bản nhạc.');
  }

  const builtSymbol = `${root}${rootAcc}${quality}${bass ? `/${bass}` : ''}`;

  return (
    <View style={styles.container}>
      {/* Harmony Style & Density */}
      <View style={styles.section}>
        <Text style={styles.label}>Phong cách gợi ý hòa âm</Text>
        <View style={styles.row}>
          <Button
            label="Cơ bản (dễ đệm)"
            selected={style === 'basic'}
            compact
            onPress={() => setStyle('basic')}
          />
          <Button
            label="Nâng cao (màu & bass đảo)"
            selected={style === 'rich'}
            compact
            onPress={() => setStyle('rich')}
          />
        </View>
        <View style={styles.row}>
          <Button
            label="1 hợp âm / ô"
            selected={density === '1-per-bar'}
            compact
            onPress={() => setDensity('1-per-bar')}
          />
          <Button
            label="2 hợp âm / ô"
            selected={density === '2-per-bar'}
            compact
            onPress={() => setDensity('2-per-bar')}
          />
        </View>
      </View>

      {/* Auto-suggest actions */}
      <View style={styles.section}>
        <View style={styles.row}>
          <Button
            label="✨ Gợi ý chỗ trống"
            tone="primary"
            compact
            onPress={() => runAutoSuggest(false, false)}
          />
          <Button
            label="Gợi ý ô này"
            compact
            onPress={() => runAutoSuggest(true, true)}
          />
        </View>
        <View style={styles.row}>
          <Button
            label="Gợi ý lại toàn bộ (ghi đè)"
            compact
            onPress={() => runAutoSuggest(true, false)}
          />
          <Button label="Xóa hết hợp âm" danger compact onPress={clearAllChords} />
        </View>
      </View>

      {/* Top 3 suggestions for active measure */}
      <View style={styles.divider} />
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>Gợi ý cho ô nhịp {measureIndex + 1}</Text>
          {targetEntry?.chord && (
            <Button label={`Xóa (${targetEntry.chord})`} danger compact onPress={() => setChordAtTarget(undefined)} />
          )}
        </View>
        <View style={styles.suggestionList}>
          {measureSuggestions.map((item, idx) => (
            <View key={item.symbol} style={styles.suggestionCard}>
              <View style={styles.suggestionInfo}>
                <Text style={styles.suggestionSymbol}>
                  {idx + 1}. {item.symbol}
                </Text>
                <Text style={styles.suggestionReason}>{item.reason}</Text>
              </View>
              <Button
                label={targetEntry?.chord === item.symbol ? 'Đang dùng' : 'Gắn'}
                selected={targetEntry?.chord === item.symbol}
                compact
                onPress={() => setChordAtTarget(item.symbol)}
              />
            </View>
          ))}
        </View>
      </View>

      {/* Manual chord builder */}
      <View style={styles.divider} />
      <View style={styles.section}>
        <Text style={styles.heading}>Chọn / gõ hợp âm thủ công</Text>
        <View style={styles.manualRow}>
          <TextInput
            accessibilityLabel="Nhập ký hiệu hợp âm thủ công"
            value={customChord}
            onChangeText={setCustomChord}
            placeholder="VD: C, Am7, G/B, Fmaj7..."
            placeholderTextColor={p.muted}
            style={[styles.input, styles.manualInput]}
            onSubmitEditing={() => {
              if (customChord.trim()) {
                setChordAtTarget(customChord);
                setCustomChord('');
              }
            }}
          />
          <Button
            label="Gắn"
            compact
            onPress={() => {
              if (customChord.trim()) {
                setChordAtTarget(customChord);
                setCustomChord('');
              }
            }}
          />
        </View>

        <Text style={styles.label}>Ghép nhanh: {builtSymbol}</Text>
        <View style={styles.row}>
          {LETTERS.map(letter => (
            <Button
              key={letter}
              label={letter}
              selected={root === letter}
              compact
              onPress={() => setRoot(letter)}
            />
          ))}
          {(['', '#', 'b'] as const).map(acc => (
            <Button
              key={acc || 'nat'}
              label={acc === '' ? '♮' : acc}
              selected={rootAcc === acc}
              compact
              onPress={() => setRootAcc(acc)}
            />
          ))}
        </View>
        <View style={styles.row}>
          {QUALITIES.map(q => (
            <Button
              key={q.id || 'maj'}
              label={q.label}
              selected={quality === q.id}
              compact
              onPress={() => setQuality(q.id)}
            />
          ))}
        </View>
        <View style={styles.manualRow}>
          <TextInput
            accessibilityLabel="Nốt bass đảo tùy chọn"
            value={bass}
            onChangeText={text => setBass(text.replace(/[^A-Ga-g#b]/g, '').slice(0, 2))}
            placeholder="Bass đảo (tùy chọn, VD: B, E, G)"
            placeholderTextColor={p.muted}
            style={[styles.input, styles.manualInput]}
          />
          <Button
            label={`Gắn ${builtSymbol}`}
            tone="primary"
            compact
            onPress={() => setChordAtTarget(builtSymbol)}
          />
        </View>
      </View>

      {feedback ? (
        <Text accessibilityLiveRegion="polite" style={styles.feedback}>
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  section: {
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heading: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 14,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  divider: {
    height: 1,
    backgroundColor: p.border,
    marginVertical: 2,
  },
  suggestionList: {
    gap: 6,
  },
  suggestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: p.input,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  suggestionInfo: {
    flex: 1,
    gap: 2,
  },
  suggestionSymbol: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 14,
  },
  suggestionReason: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  manualRow: {
    flexDirection: 'row',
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
  manualInput: {
    flex: 1,
  },
  feedback: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
});
