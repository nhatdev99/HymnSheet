import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  changeKeyOnly,
  keyLabel,
  KeySignature,
  MAJOR_KEY_OPTIONS,
  MINOR_KEY_OPTIONS,
  Score,
  scoreOutOfRangeStats,
  shiftScoreOctave,
  transposeScore,
  transposeScoreToKey,
} from '../score';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

type Props = {
  score: Score;
  onChange: (next: Score) => void;
};

export function TransposeBar({ score, onChange }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [keyOnly, setKeyOnly] = useState(false);
  const [notice, setNotice] = useState('');

  const rangeStats = scoreOutOfRangeStats(score.measures);

  function handleStepTranspose(semitones: -1 | 1) {
    const prevLabel = keyLabel(score.key);
    const result = transposeScore(score, semitones);
    onChange(result.score);
    const dir = semitones > 0 ? '+1' : '-1';
    setNotice(
      `Đã đổi tone: ${prevLabel} → ${keyLabel(result.score.key)} (${dir} nửa cung · ${result.notesChanged} nốt, ${result.chordsChanged} hợp âm)`,
    );
  }

  function handleSelectKey(target: KeySignature) {
    const prevLabel = keyLabel(score.key);
    if (keyOnly) {
      const next = changeKeyOnly(score, target);
      onChange(next);
      setNotice(`Đã đổi hóa biểu sang ${keyLabel(target)} (giữ nguyên nốt).`);
    } else {
      const result = transposeScoreToKey(score, target);
      onChange(result.score);
      const sign = result.semitones > 0 ? `+${result.semitones}` : String(result.semitones);
      setNotice(
        `Đã đổi tone: ${prevLabel} → ${keyLabel(result.score.key)} (${sign} nửa cung · ${result.notesChanged} nốt, ${result.chordsChanged} hợp âm)`,
      );
    }
    setPickerOpen(false);
  }

  function handleOctaveShift(direction: -1 | 1) {
    const result = shiftScoreOctave(score, direction);
    onChange(result.score);
    setNotice(
      direction > 0
        ? `Đã nâng toàn bộ ${result.notesChanged} nốt lên 1 quãng tám (+8).`
        : `Đã hạ toàn bộ ${result.notesChanged} nốt xuống 1 quãng tám (-8).`,
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.bar}>
        <View style={styles.keyGroup}>
          <Text style={styles.label}>Giọng / Tone</Text>
          <Button
            label={`${keyLabel(score.key)} ▾`}
            onPress={() => setPickerOpen(true)}
            compact
            accessibilityLabel={`Chọn giọng hiện tại ${keyLabel(score.key)}`}
          />
        </View>

        <View style={styles.stepGroup}>
          <Button
            label="-½ Tone"
            onPress={() => handleStepTranspose(-1)}
            compact
            accessibilityLabel="Hạ nửa cung"
          />
          <Button
            label="+½ Tone"
            onPress={() => handleStepTranspose(1)}
            compact
            accessibilityLabel="Nâng nửa cung"
          />
        </View>
      </View>

      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </Text>
      ) : null}

      {(rangeStats.highCount > 0 || rangeStats.lowCount > 0) && (
        <View style={styles.rangeWarning}>
          <Text style={styles.rangeWarningText}>
            {rangeStats.highCount > 0 && rangeStats.lowCount > 0
              ? `Có ${rangeStats.highCount} nốt cao hơn C6 và ${rangeStats.lowCount} nốt thấp hơn G3.`
              : rangeStats.highCount > 0
                ? `Có ${rangeStats.highCount} nốt vượt trên C6.`
                : `Có ${rangeStats.lowCount} nốt xuống dưới G3.`}
          </Text>
          <View style={styles.rangeActions}>
            {rangeStats.highCount > 0 && (
              <Button label="Hạ 1 quãng tám (-8)" onPress={() => handleOctaveShift(-1)} compact />
            )}
            {rangeStats.lowCount > 0 && (
              <Button label="Nâng 1 quãng tám (+8)" onPress={() => handleOctaveShift(1)} compact />
            )}
          </View>
        </View>
      )}

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={styles.modalCard} onPress={e => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn giọng (Key Signature)</Text>
              <Button label="Đóng" tone="ghost" compact onPress={() => setPickerOpen(false)} />
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: keyOnly }}
              onPress={() => setKeyOnly(v => !v)}
              style={styles.checkboxRow}
            >
              <View style={[styles.checkboxBox, keyOnly && styles.checkboxChecked]}>
                {keyOnly ? <Text style={styles.checkboxTick}>✓</Text> : null}
              </View>
              <Text style={styles.checkboxLabel}>
                Chỉ đổi hóa biểu (giữ nguyên nốt & hợp âm hiện tại)
              </Text>
            </Pressable>

            <ScrollView style={styles.keyScroll} contentContainerStyle={styles.keyScrollContent}>
              <Text style={styles.groupHeading}>Giọng Trưởng (Major)</Text>
              <View style={styles.keyGrid}>
                {MAJOR_KEY_OPTIONS.map(opt => {
                  const selected = opt.fifths === score.key.fifths && opt.mode === score.key.mode;
                  return (
                    <Button
                      key={`M-${opt.fifths}`}
                      label={keyLabel(opt)}
                      selected={selected}
                      compact
                      onPress={() => handleSelectKey(opt)}
                    />
                  );
                })}
              </View>

              <Text style={styles.groupHeading}>Giọng Thứ (Minor)</Text>
              <View style={styles.keyGrid}>
                {MINOR_KEY_OPTIONS.map(opt => {
                  const selected = opt.fifths === score.key.fifths && opt.mode === score.key.mode;
                  return (
                    <Button
                      key={`m-${opt.fifths}`}
                      label={keyLabel(opt)}
                      selected={selected}
                      compact
                      onPress={() => handleSelectKey(opt)}
                    />
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: p.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  keyGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  stepGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  label: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 13,
  },
  notice: {
    color: p.accent,
    fontFamily: fonts.strong,
    fontSize: 12,
    lineHeight: 18,
  },
  rangeWarning: {
    backgroundColor: '#fef6e4',
    borderColor: '#e9cc8c',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rangeWarningText: {
    color: '#6b4714',
    fontFamily: fonts.strong,
    fontSize: 12,
    flexShrink: 1,
  },
  rangeActions: {
    flexDirection: 'row',
    gap: 6,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 56, 48, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    backgroundColor: p.paper,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: p.border,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modalTitle: {
    color: p.ink,
    fontFamily: fonts.display,
    fontSize: 22,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: p.input,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: p.border,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: p.muted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: p.paper,
  },
  checkboxChecked: {
    borderColor: p.accent,
    backgroundColor: p.accent,
  },
  checkboxTick: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  checkboxLabel: {
    flex: 1,
    color: p.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  keyScroll: {
    maxHeight: 360,
  },
  keyScrollContent: {
    gap: 10,
    paddingBottom: 8,
  },
  groupHeading: {
    color: p.muted,
    fontFamily: fonts.strong,
    fontSize: 12,
    marginTop: 4,
  },
  keyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
