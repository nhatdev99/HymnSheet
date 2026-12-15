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
  ): void;
  playChord(
    midis: number[],
    velocity: number,
    instrument: string,
    durationMs: number,
    strumMs: number,
  ): void;
  playClick(accented: boolean): void;
  stopAll(): void;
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
): void {
  NativeModule?.noteOn(midi, velocity, instrument, durationMs, isChord);
}

export function playNativeChord(
  midis: number[],
  velocity: number,
  instrument: NativeAudioInstrument,
  durationMs: number,
  strumMs = 0,
): void {
  NativeModule?.playChord(midis, velocity, instrument, durationMs, strumMs);
}

export function playNativeClick(accented: boolean): void {
  NativeModule?.playClick(accented);
}

export function stopNativeAudio(): void {
  NativeModule?.stopAll();
}
