import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Accidental,
  BaseDuration,
  canDotDuration,
  defaultAlterForStep,
  DURATIONS,
  Entry,
  INPUT_HIGHEST_STEP,
  INPUT_LOWEST_STEP,
  KeySignature,
  Pitch,
  pitchLabel,
  stepLabel,
} from '../score';
import { fonts, palette as p } from '../theme';
import { Button } from './Button';

const LOWER_STEPS = Array.from({ length: 10 }, (_, i) => INPUT_LOWEST_STEP + i); // G3..B4 (-3..6)
const UPPER_STEPS = Array.from(
  { length: INPUT_HIGHEST_STEP - 6 },
  (_, i) => 7 + i,
); // C5..C6 (7..14)

const SECTION_PRESETS = ['Phiên khúc', 'ĐK', 'Verse', 'Chorus', 'Coda'] as const;

type Props = {
  selected: Entry | undefined;
  duration: BaseDuration;
  dotted: boolean;
  accidental: Accidental;
  keySignature: KeySignature;
  measureIndex: number;
  isPickup: boolean;
  sectionLabel: string;
  onChooseDuration: (value: BaseDuration) => void;
  onToggleDotted: () => void;
  onChooseAccidental: (value: Accidental) => void;
  onPutPitch: (pitch: Pitch | null) => void;
  onToggleTie: () => void;
  onDeleteEntry: () => void;
  onDeselect: () => void;
  onTogglePickup: () => void;
  onChangeSection: (section: string) => void;
};

export function NoteInspector({
  selected,
  duration,
  dotted,
  accidental,
  keySignature,
  measureIndex,
  isPickup,
  sectionLabel,
  onChooseDuration,
  onToggleDotted,
  onChooseAccidental,
  onPutPitch,
  onToggleTie,
  onDeleteEntry,
  onDeselect,
  onTogglePickup,
  onChangeSection,
}: Props) {
  const activeAlter: Accidental = selected?.pitch ? selected.pitch.alter : accidental;
  const activeDotted = selected ? Boolean(selected.dotted) : dotted;
  const activeDuration = selected ? selected.duration : duration;
  const canDot = canDotDuration(activeDuration);

  function handleStepPress(step: number) {
    // When adding a new note, if accidental wasn't explicitly forced or if matching key sig, use key default unless user picked a specific accidental
    const nextAlter: Accidental = selected?.pitch
      ? selected.pitch.alter
      : accidental !== 0
        ? accidental
        : defaultAlterForStep(step, keySignature.fifths);
    onPutPitch({ step, alter: nextAlter });
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>
          {selected
            ? selected.pitch
              ? `Đang sửa: ${pitchLabel(selected.pitch)}`
              : 'Đang sửa: Dấu lặng'
            : 'Nhập nốt mới'}
        </Text>
        {selected && <Button label="Bỏ chọn" tone="ghost" compact onPress={onDeselect} />}
      </View>

      {/* Duration + Dotted + Tie */}
      <View style={styles.section}>
        <Text style={styles.label}>Trường độ</Text>
        <View style={styles.row}>
          {DURATIONS.map(item => (
            <Button
              key={item.ticks}
              label={`${item.name}`}
              selected={activeDuration === item.ticks}
              compact
              onPress={() => onChooseDuration(item.ticks)}
            />
          ))}
        </View>
        <View style={styles.row}>
          <Button
            label="Chấm dôi (·)"
            selected={activeDotted}
            disabled={!canDot}
            compact
            onPress={onToggleDotted}
          />
          <Button
            label="Nối nốt (Tie)"
            selected={Boolean(selected?.tieToNext)}
            disabled={!selected || selected.pitch === null}
            compact
            onPress={onToggleTie}
          />
        </View>
      </View>

      {/* Accidentals */}
      <View style={styles.section}>
        <Text style={styles.label}>Dấu hóa</Text>
        <View style={styles.row}>
          {([
            { value: -1 as Accidental, label: '♭ Giáng' },
            { value: 0 as Accidental, label: '♮ Bình' },
            { value: 1 as Accidental, label: '♯ Thăng' },
          ]).map(item => (
            <Button
              key={item.value}
              label={item.label}
              selected={activeAlter === item.value}
              compact
              onPress={() => onChooseAccidental(item.value)}
            />
          ))}
        </View>
      </View>

      {/* Pitch buttons (International notation) */}
      <View style={styles.section}>
        <Text style={styles.label}>Cao độ · Quãng 3–4 (G3–B4)</Text>
        <View style={styles.row}>
          {LOWER_STEPS.map(step => (
            <Button
              key={step}
              label={stepLabel(step)}
              selected={selected?.pitch?.step === step}
              compact
              onPress={() => handleStepPress(step)}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Cao độ · Quãng 5–6 (C5–C6)</Text>
        <View style={styles.row}>
          {UPPER_STEPS.map(step => (
            <Button
              key={step}
              label={stepLabel(step)}
              selected={selected?.pitch?.step === step}
              compact
              onPress={() => handleStepPress(step)}
            />
          ))}
        </View>
      </View>

      {/* Rest & Delete */}
      <View style={styles.row}>
        <Button
          label="Dấu lặng"
          selected={selected?.pitch === null}
          compact
          onPress={() => onPutPitch(null)}
        />
        {selected && <Button label="Xóa ký hiệu" danger compact onPress={onDeleteEntry} />}
      </View>

      {/* Measure properties: Section label + Pickup */}
      <View style={styles.divider} />
      <View style={styles.section}>
        <Text style={styles.label}>Nhãn đoạn cho ô nhịp {measureIndex + 1}</Text>
        <TextInput
          accessibilityLabel="Nhãn đoạn của ô nhịp"
          value={sectionLabel}
          onChangeText={onChangeSection}
          placeholder="VD: Phiên khúc, ĐK, Verse..."
          placeholderTextColor={p.muted}
          maxLength={24}
          style={styles.input}
        />
        <View style={styles.row}>
          {SECTION_PRESETS.map(preset => (
            <Button
              key={preset}
              label={preset}
              selected={sectionLabel === preset}
              compact
              onPress={() => onChangeSection(sectionLabel === preset ? '' : preset)}
            />
          ))}
        </View>
        {measureIndex === 0 && (
          <View style={styles.pickupRow}>
            <Button
              label={isPickup ? '✓ Ô 1 là nhịp lấy đà' : 'Đặt ô 1 làm nhịp lấy đà'}
              selected={isPickup}
              compact
              onPress={onTogglePickup}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heading: {
    color: p.ink,
    fontFamily: fonts.strong,
    fontSize: 15,
  },
  section: {
    gap: 6,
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
    marginVertical: 2,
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
  pickupRow: {
    marginTop: 4,
    alignItems: 'flex-start',
  },
});
