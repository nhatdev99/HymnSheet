import {
  isNativeAudioAvailable,
  playNativeChord,
  playNativeClick,
  playNativeNote,
  stopNativeAudio,
  warmUpNativeAudio,
} from '../../modules/hymnsheet-audio';
import { pitchToMidi } from '../music/theory';
import type { Pitch, PlaybackInstrument } from '../music/types';

type WebAudioWindow = {
  AudioContext?: new () => AudioContext;
  webkitAudioContext?: new () => AudioContext;
};

let webCtx: AudioContext | null = null;
let webMaster: GainNode | null = null;
let webReverb: ConvolverNode | null = null;
let webReverbGain: GainNode | null = null;
const activeStopHandles = new Set<() => void>();

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function buildImpulseResponse(ctx: AudioContext, durationSec = 1.6, decay = 2.4): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      channelData[i] = (Math.random() * 2 - 1) * env * 0.5;
    }
  }
  return impulse;
}

function ensureWebAudio(): AudioContext | null {
  if (typeof globalThis === 'undefined') return null;
  const win = globalThis as unknown as WebAudioWindow;
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;

  if (!webCtx) {
    try {
      webCtx = new Ctor();
      webMaster = webCtx.createGain();
      webMaster.gain.value = 0.78;

      // Soft dynamics compressor so polyphonic chords + melody never clip
      const comp = webCtx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.15;

      webReverb = webCtx.createConvolver();
      webReverb.buffer = buildImpulseResponse(webCtx, 1.5, 2.5);
      webReverbGain = webCtx.createGain();
      webReverbGain.gain.value = 0.22;

      webMaster.connect(comp);
      webMaster.connect(webReverb);
      webReverb.connect(webReverbGain);
      webReverbGain.connect(comp);
      comp.connect(webCtx.destination);
    } catch {
      return null;
    }
  }

  if (webCtx.state === 'suspended') {
    webCtx.resume().catch(() => {});
  }
  return webCtx;
}

function playWebSynthNote(
  midi: number,
  velocity: number,
  instrument: PlaybackInstrument,
  durationMs: number,
  isChord: boolean,
  delayMs = 0,
): void {
  const ctx = ensureWebAudio();
  if (!ctx || !webMaster) return;

  if (webReverbGain) {
    webReverbGain.gain.setTargetAtTime(
      instrument === 'organ' ? 0.34 : instrument === 'guitar' ? 0.16 : 0.22,
      ctx.currentTime,
      0.04,
    );
  }

  const startAt = ctx.currentTime + Math.max(0, delayMs) / 1000;
  const durSec = Math.max(0.06, Math.min(10, durationMs / 1000));
  const freq = midiToFreq(Math.max(21, Math.min(108, midi)));
  const gainScale = isChord ? 0.30 : 0.44;
  const peakGain = Math.max(0.03, Math.min(0.8, velocity * gainScale));

  const voiceGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';

  const oscs: OscillatorNode[] = [];
  const subGains: GainNode[] = [];

  const addOsc = (type: OscillatorType, ratio: number, amp: number) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * ratio, startAt);
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, startAt);
    osc.connect(g);
    g.connect(filter);
    oscs.push(osc);
    subGains.push(g);
  };

  let releaseSec = 0.22;

  if (instrument === 'organ') {
    // Classic church organ pipe registration: 16' + 8' + 4' + 2⅔' + 2'
    addOsc('sine', 0.5, 0.22);
    addOsc('sine', 1.0, 0.48);
    addOsc('triangle', 2.0, 0.22);
    addOsc('sine', 3.0, 0.11);
    addOsc('sine', 4.0, 0.08);
    filter.frequency.setValueAtTime(2800, startAt);
    voiceGain.gain.setValueAtTime(0.0001, startAt);
    voiceGain.gain.linearRampToValueAtTime(peakGain * 0.85, startAt + 0.028);
    voiceGain.gain.setValueAtTime(peakGain * 0.82, startAt + durSec);
    releaseSec = 0.18;
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, startAt + durSec + releaseSec);
  } else if (instrument === 'guitar') {
    // Warm nylon acoustic guitar pluck with fast brightness decay
    addOsc('triangle', 1.0, 0.62);
    addOsc('sine', 2.0, 0.28);
    addOsc('sine', 3.0, 0.12);
    filter.frequency.setValueAtTime(Math.min(4200, freq * 6.5), startAt);
    filter.frequency.exponentialRampToValueAtTime(Math.max(550, freq * 1.9), startAt + Math.min(durSec, 0.65));
    voiceGain.gain.setValueAtTime(0.0001, startAt);
    voiceGain.gain.linearRampToValueAtTime(peakGain, startAt + 0.006);
    voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakGain * 0.18), startAt + durSec);
    releaseSec = 0.26;
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, startAt + durSec + releaseSec);
  } else {
    // Warm acoustic piano: bright hammer transient softening into rich wooden resonance
    addOsc('triangle', 1.0, 0.58);
    addOsc('sine', 2.0, 0.26);
    addOsc('sine', 3.0, 0.11);
    addOsc('sine', 4.0, 0.05);
    filter.frequency.setValueAtTime(Math.min(5200, freq * 8.0), startAt);
    filter.frequency.exponentialRampToValueAtTime(Math.max(680, freq * 2.2), startAt + Math.min(durSec, 0.85));
    voiceGain.gain.setValueAtTime(0.0001, startAt);
    voiceGain.gain.linearRampToValueAtTime(peakGain, startAt + 0.007);
    voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0008, peakGain * 0.24), startAt + durSec);
    releaseSec = 0.24;
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, startAt + durSec + releaseSec);
  }

  filter.connect(voiceGain);
  voiceGain.connect(webMaster);

  const stopAt = startAt + durSec + releaseSec + 0.03;
  for (const osc of oscs) {
    osc.start(startAt);
    osc.stop(stopAt);
  }

  let cleaned = false;
  const stopNow = () => {
    if (cleaned) return;
    cleaned = true;
    activeStopHandles.delete(stopNow);
    try {
      const now = ctx.currentTime;
      voiceGain.gain.cancelScheduledValues(now);
      voiceGain.gain.setTargetAtTime(0.0001, now, 0.015);
      for (const osc of oscs) {
        try {
          osc.stop(now + 0.04);
        } catch {
          // Already stopped
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  activeStopHandles.add(stopNow);
  if (oscs.length > 0) {
    oscs[0].onended = () => {
      activeStopHandles.delete(stopNow);
      cleaned = true;
      try {
        voiceGain.disconnect();
        filter.disconnect();
      } catch {
        // Ignore
      }
    };
  }
}

function playWebClick(accented: boolean, delayMs = 0): void {
  const ctx = ensureWebAudio();
  if (!ctx) return;
  const now = ctx.currentTime + Math.max(0, delayMs) / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(accented ? 1320 : 880, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(accented ? 0.28 : 0.17, now + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.04);
}

export function warmUpAudio(instrument: PlaybackInstrument): void {
  if (isNativeAudioAvailable()) {
    warmUpNativeAudio(instrument);
    return;
  }
  ensureWebAudio();
}

export function playMelodyNote(
  midi: number,
  velocity: number,
  instrument: PlaybackInstrument,
  durationMs: number,
  delayMs = 0,
): void {
  if (isNativeAudioAvailable()) {
    playNativeNote(midi, velocity, instrument, durationMs, false, delayMs);
    return;
  }
  playWebSynthNote(midi, velocity, instrument, durationMs, false, delayMs);
}

export function playAccompanimentChord(
  midis: number[],
  velocity: number,
  instrument: PlaybackInstrument,
  durationMs: number,
  strumMs = 0,
  delayMs = 0,
): void {
  if (midis.length === 0) return;
  if (isNativeAudioAvailable()) {
    playNativeChord(midis, velocity, instrument, durationMs, strumMs, delayMs);
    return;
  }
  midis.forEach((midi, idx) => {
    playWebSynthNote(midi, velocity, instrument, durationMs, true, delayMs + idx * strumMs);
  });
}

export function playMetronomeClick(accented: boolean, delayMs = 0): void {
  if (isNativeAudioAvailable()) {
    playNativeClick(accented, delayMs);
    return;
  }
  playWebClick(accented, delayMs);
}

export function stopAllAudio(): void {
  if (isNativeAudioAvailable()) {
    stopNativeAudio();
    return;
  }
  for (const stopFn of Array.from(activeStopHandles)) {
    stopFn();
  }
}

/**
 * Plays a short, responsive note preview immediately when tapping or editing a note on the staff.
 */
export function auditionPitch(pitch: Pitch, instrument: PlaybackInstrument): void {
  const midi = pitchToMidi(pitch);
  const durationMs = instrument === 'organ' ? 380 : 420;
  playMelodyNote(midi, 0.72, instrument, durationMs);
}

export function keyTonicPc(fifths: number, mode: 'major' | 'minor'): number {
  const majorPc = ((fifths * 7) % 12 + 12) % 12;
  return mode === 'minor' ? (majorPc + 9) % 12 : majorPc;
}

/**
 * Pitch Pipe (Bắt tông nhanh): plays a warm ~2.5s tonic chord + tonic melody note
 * for the given key so singers/musicians can lock into the starting pitch immediately.
 */
export function playPitchPipe(
  tonicPc: number,
  mode: 'major' | 'minor',
  instrument: PlaybackInstrument,
): void {
  const rootMidi = 60 + (((tonicPc % 12) + 12) % 12); // C4..B4
  const bassMidi = rootMidi - 12; // C3..B3
  const third = mode === 'minor' ? 3 : 4;
  const chordMidis = [bassMidi, rootMidi, rootMidi + third, rootMidi + 7];
  warmUpAudio(instrument);
  playAccompanimentChord(chordMidis, 0.78, instrument, 2500, instrument === 'guitar' ? 24 : 14, 0);
  playMelodyNote(rootMidi, 0.85, instrument, 2400, 180);
}
