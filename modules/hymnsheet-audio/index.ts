import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativeAudioInstrument = 'piano' | 'organ' | 'guitar';

type HymnSheetAudioNativeInterface = {
  warmUp(instrument: string): void;
  noteOn(
    midi: number,
    velocity: number,
    instrument: string,
    durationMs: number,
    isChord: boolean,
    delayMs?: number,
  ): void;
  playChord(
    midis: number[],
    velocity: number,
    instrument: string,
    durationMs: number,
    strumMs: number,
    delayMs?: number,
  ): void;
  playClick(accented: boolean, delayMs?: number): void;
  stopAll(): void;
  startTuner?(): boolean;
  stopTuner?(): void;
  getTunerFrequency?(): number;
};

const NativeModule = requireOptionalNativeModule<HymnSheetAudioNativeInterface>('HymnSheetAudio');

export function isNativeAudioAvailable(): boolean {
  return NativeModule !== null;
}

export function warmUpNativeAudio(instrument: NativeAudioInstrument): void {
  NativeModule?.warmUp(instrument);
}

export function playNativeNote(
  midi: number,
  velocity: number,
  instrument: NativeAudioInstrument,
  durationMs: number,
  isChord = false,
  delayMs = 0,
): void {
  NativeModule?.noteOn(midi, velocity, instrument, durationMs, isChord, delayMs);
}

export function playNativeChord(
  midis: number[],
  velocity: number,
  instrument: NativeAudioInstrument,
  durationMs: number,
  strumMs = 0,
  delayMs = 0,
): void {
  NativeModule?.playChord(midis, velocity, instrument, durationMs, strumMs, delayMs);
}

export function playNativeClick(accented: boolean, delayMs = 0): void {
  NativeModule?.playClick(accented, delayMs);
}

export function stopNativeAudio(): void {
  NativeModule?.stopAll();
}

export function startNativeTuner(): boolean {
  return Boolean(NativeModule?.startTuner?.());
}

export function stopNativeTuner(): void {
  NativeModule?.stopTuner?.();
}

export function getNativeTunerFrequency(): number {
  return NativeModule?.getTunerFrequency?.() ?? 0;
}
