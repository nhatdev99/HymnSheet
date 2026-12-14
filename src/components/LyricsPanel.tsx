import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  findNextLyricPosition,
  isLyricContinuation,
  isSlurContinuation,
  isTiedContinuation,
  MAX_VERSES,
  pitchLabel,
  Score,
} from '../score';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  score: Score;
  measureIndex: number;
  entryIndex: number | null;
  activeVerse: number;
  onChangeActiveVerse: (verse: number) => void;
  onSelectPosition: (measureIndex: number, entryIndex: number) => void;
  onChangeScore: (next: Score) => void;
};

function tokenizePhrase(phrase: string): string[] {
  const tokens: string[] = [];
  for (const word of phrase.trim().split(/\s+/)) {
    if (!word) continue;
    // Support hyphenated syllables like "Ha-lê-lu-gia" -> ["Ha-", "lê-", "lu-", "gia"]
    if (word.includes('-') && word.length > 1) {
      const parts = word.split('-').filter(Boolean);
      parts.forEach((part, idx) => {
        tokens.push(idx < parts.length - 1 ? `${part}-` : part);
      });
    } else {
      tokens.push(word);
    }
  }
  return tokens;
}

export function LyricsPanel({
  score,
  measureIndex,
  entryIndex,
  activeVerse,
  onChangeActiveVerse,
  onSelectPosition,
  onChangeScore,
}: Props) {
  const [phraseText, setPhraseText] = useState('');
  const [feedback, setFeedback] = useState('');

  const measure = score.measures[measureIndex];
  const selected = entryIndex !== null ? measure?.entries[entryIndex] : undefined;
  const tiedContinuation =
    entryIndex !== null && isTiedContinuation(score.measures, measureIndex, entryIndex);
  const slurContinuation =
    entryIndex !== null && isSlurContinuation(score.measures, measureIndex, entryIndex);

  function setVerseCount(nextCount: number) {
    const clamped = Math.max(1, Math.min(MAX_VERSES, nextCount));
    onChangeScore({
      ...score,
      verseCount: clamped,
      updatedAt: Date.now(),
    });
    if (activeVerse >= clamped) {
      onChangeActiveVerse(clamped - 1);
    }
  }

  function updateSyllable(verseIdx: number, rawText: string) {
    if (entryIndex === null || !selected || selected.pitch === null) return;

    // Auto-advance when user types trailing space
    const advanceAfter = rawText.endsWith(' ') && rawText.trim().length > 0;
    const cleaned = advanceAfter ? rawText.trim() : rawText;

    const nextLyrics = Array.from(
      { length: Math.max(score.verseCount, verseIdx + 1) },
      (_, idx) => (idx === verseIdx ? cleaned : selected.lyrics?.[idx] ?? ''),
    );
    const hasAny = nextLyrics.some(item => item.trim().length > 0);

    const nextScore: Score = {
      ...score,
      measures: score.measures.map((m, mIdx) =>
        mIdx !== measureIndex
          ? m
          : {
              ...m,
              entries: m.entries.map((e, eIdx) =>
                eIdx !== entryIndex ? e : { ...e, lyrics: hasAny ? nextLyrics : undefined },
              ),
            },
      ),
      updatedAt: Date.now(),
    };

    onChangeScore(nextScore);
    setFeedback('');

    if (advanceAfter) {
      jumpToNextNote(nextScore);
    }
  }

  function jumpToNextNote(currentScore: Score = score) {
    const startEntry = entryIndex === null ? -1 : entryIndex;
    const nextPos = findNextLyricPosition(currentScore.measures, measureIndex, startEntry);
    if (nextPos) {
      onSelectPosition(nextPos.measureIndex, nextPos.entryIndex);
      setFeedback('');
    } else {
      setFeedback('Đã đến nốt cuối cùng của bản nhạc.');
    }
  }

  function distributePhrase(acrossWholeScore: boolean) {
    const syllables = tokenizePhrase(phraseText);
    if (syllables.length === 0) {
      setFeedback('Hãy nhập ít nhất 1 âm tiết trước khi rải lời.');
      return;
    }

    const targets: { mIdx: number; eIdx: number }[] = [];
    const startMeasure = measureIndex;
    const endMeasure = acrossWholeScore ? score.measures.length - 1 : measureIndex;
    const startEntry = entryIndex !== null ? entryIndex : 0;

    for (let m = startMeasure; m <= endMeasure; m++) {
      const entries = score.measures[m].entries;
      const from = m === startMeasure ? startEntry : 0;
      for (let e = from; e < entries.length; e++) {
        if (entries[e].pitch !== null && !isLyricContinuation(score.measures, m, e)) {
          targets.push({ mIdx: m, eIdx: e });
        }
      }
    }

    if (targets.length === 0) {
      setFeedback(
        'Không có nốt nào để rải lời (dấu lặng, nốt nối ngân và nốt phụ trong dấu luyến sẽ tự động bỏ qua).',
      );
      return;
    }

    const assignedCount = Math.min(syllables.length, targets.length);
    const updates = new Map<string, string>();
    for (let i = 0; i < assignedCount; i++) {
      updates.set(`${targets[i].mIdx}:${targets[i].eIdx}`, syllables[i]);
    }

    const nextMeasures = score.measures.map((m, mIdx) => ({
      ...m,
      entries: m.entries.map((entry, eIdx) => {
        const syllable = updates.get(`${mIdx}:${eIdx}`);
        if (syllable === undefined) return entry;
        const nextLyrics = Array.from(
          { length: Math.max(score.verseCount, activeVerse + 1) },
          (_, idx) => (idx === activeVerse ? syllable : entry.lyrics?.[idx] ?? ''),
        );
        return { ...entry, lyrics: nextLyrics };
      }),
    }));

    onChangeScore({
      ...score,
      measures: nextMeasures,
      updatedAt: Date.now(),
    });
    setPhraseText('');
    setFeedback(
      syllables.length > assignedCount
        ? `Đã rải ${assignedCount}/${syllables.length} âm tiết vào Lời ${activeVerse + 1} (còn dư ${syllables.length - assignedCount} âm tiết do hết nốt).`
        : `Đã rải ${assignedCount} âm tiết vào Lời ${activeVerse + 1}.`,
    );
  }

  return (
    <View style={styles.container}>
      {/* Verse management */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>Số dòng lời ({score.verseCount}/{MAX_VERSES})</Text>
          <View style={styles.row}>
            {score.verseCount > 1 && (
              <Button
                label="- Bớt lời"
                compact
                tone="ghost"
                onPress={() => setVerseCount(score.verseCount - 1)}
              />
            )}
            {score.verseCount < MAX_VERSES && (
              <Button
                label="+ Thêm lời"
                compact
                onPress={() => setVerseCount(score.verseCount + 1)}
              />
            )}
          </View>
        </View>
        <View style={styles.row}>
          {Array.from({ length: score.verseCount }, (_, vIdx) => (
            <Button
              key={vIdx}
              label={`Lời ${vIdx + 1}`}
              selected={activeVerse === vIdx}
              compact
              onPress={() => onChangeActiveVerse(vIdx)}
            />
          ))}
        </View>
      </View>

      {/* Mode 1: Note-by-note syllable input */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>Nhập từng âm tiết</Text>
          <Button label="Nốt tiếp ›" compact onPress={() => jumpToNextNote()} />
        </View>

        {!selected ? (
          <Text style={styles.hint}>
            Chạm vào một nốt trên khuông nhạc (hoặc bấm “Nốt tiếp ›”) để bắt đầu viết lời.
          </Text>
        ) : selected.pitch === null ? (
          <Text style={styles.hint}>
            Ký hiệu đang chọn là dấu lặng. Bấm “Nốt tiếp ›” để nhảy tới nốt hát tiếp theo.
          </Text>
        ) : tiedContinuation ? (
          <Text style={styles.hint}>
            Nốt {pitchLabel(selected.pitch)} đang nối ngân từ nốt trước nên không cần nhập âm tiết mới.
          </Text>
        ) : slurContinuation ? (
          <Text style={styles.hint}>
            Nốt {pitchLabel(selected.pitch)} đang nằm trong dấu luyến nên tự kéo dài âm tiết trước (___). Bấm “Nốt tiếp ›” để nhảy sang âm tiết tiếp theo.
          </Text>
        ) : (
          <View style={styles.noteInputs}>
            <Text style={styles.noteBadge}>
              Ô {measureIndex + 1} · Nốt {pitchLabel(selected.pitch)} (gõ dấu cách hoặc xuống dòng để sang nốt kế)
            </Text>
            {Array.from({ length: score.verseCount }, (_, vIdx) => (
              <View key={vIdx} style={styles.verseInputRow}>
                <Text style={[styles.verseTag, activeVerse === vIdx && styles.verseTagActive]}>
                  Lời {vIdx + 1}
                </Text>
                <TextInput
                  accessibilityLabel={`Âm tiết Lời ${vIdx + 1}`}
                  value={selected.lyrics?.[vIdx] ?? ''}
                  onFocus={() => onChangeActiveVerse(vIdx)}
                  onChangeText={text => updateSyllable(vIdx, text)}
                  onSubmitEditing={() => jumpToNextNote()}
                  blurOnSubmit={false}
                  placeholder="Nhập âm tiết..."
                  placeholderTextColor={p.muted}
                  style={[
                    styles.input,
                    styles.verseInput,
                    activeVerse === vIdx && styles.inputActive,
                  ]}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Mode 2: Phrase auto-distribute */}
      <View style={styles.divider} />
      <View style={styles.section}>
        <Text style={styles.heading}>Rải nhanh cả câu (Lời {activeVerse + 1})</Text>
        <Text style={styles.hint}>
          Cách âm tiết bằng dấu cách hoặc dấu gạch ngang (VD: “Chúa là ánh sáng đời con”).
        </Text>
        <TextInput
          accessibilityLabel="Nhập cả câu lời để rải vào nốt"
          value={phraseText}
          onChangeText={setPhraseText}
          placeholder="Nhập nguyên câu lời tiếng Việt..."
          placeholderTextColor={p.muted}
          multiline
          style={[styles.input, styles.multilineInput]}
        />
        <View style={styles.row}>
          <Button
            label="Rải trong ô nhịp này"
            compact
            onPress={() => distributePhrase(false)}
          />
          <Button
            label="Rải xuyên tiếp các ô sau"
            tone="primary"
            compact
            onPress={() => distributePhrase(true)}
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
  hint: {
    color: p.muted,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  noteBadge: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  noteInputs: {
    gap: 8,
  },
  verseInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  verseTag: {
    width: 44,
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
  },
  verseTagActive: {
    color: p.accent,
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
  verseInput: {
    flex: 1,
  },
  inputActive: {
    borderColor: p.accent,
    backgroundColor: p.paper,
  },
  multilineInput: {
    minHeight: 62,
    textAlignVertical: 'top',
  },
  divider: {
    height: 1,
    backgroundColor: p.border,
    marginVertical: 2,
  },
  feedback: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
});
