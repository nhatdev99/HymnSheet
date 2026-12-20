import {
  buildCountInBeats,
  buildPlaybackTimeline,
  CountInBeat,
  PlaybackCursor,
  PlaybackFrame,
  PlaybackTimeline,
  samplePlaybackFrame,
} from '../music/playback';
import type { AccompanimentStyle, ArpeggioPattern } from '../music/playback';
import type { PlaybackInstrument, PlaybackLoopRange, Score } from '../music/types';
import {
  playAccompanimentChord,
  playMelodyNote,
  playMetronomeClick,
  stopAllAudio,
  warmUpAudio,
} from './audioEngine';

export const MIN_PLAYBACK_BPM = 40;
export const MAX_PLAYBACK_BPM = 200;

export type CountInState = {
  beat: number;
  total: number;
};

export type ActiveChordState = {
  symbol: string | null;
  measureIndex: number | null;
  entryIndex: number | null;
  nextSymbol: string | null;
};

export type PlaybackStatusCallbacks = {
  onStateChange?: (playing: boolean) => void;
  onCursorChange?: (cursor: PlaybackCursor | null) => void;
  onActiveChordChange?: (chord: ActiveChordState | null) => void;
  onCountInChange?: (countIn: CountInState | null) => void;
  /** High-frequency 60fps frame callback (drives Animated.Value playhead & ribbon without React re-renders) */
  onFrame?: (frame: PlaybackFrame | null) => void;
};

export type StartPlaybackConfig = {
  score: Score;
  bpm: number;
  instrument: PlaybackInstrument;
  accompanimentStyle?: AccompanimentStyle;
  arpeggioPattern?: ArpeggioPattern;
  melodyGain?: number;
  chordGain?: number;
  playMelody?: boolean;
  playChords: boolean;
  playMetronome: boolean;
  countIn?: boolean;
  startMeasureIndex?: number;
  loopRange?: PlaybackLoopRange | null;
};

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function clampPlaybackBpm(bpm: number): number {
  return Math.max(MIN_PLAYBACK_BPM, Math.min(MAX_PLAYBACK_BPM, Math.round(bpm)));
}

/**
 * Real-time drift-free 60fps music playback controller supporting:
 * - Live tempo changes (40–200) without stopping
 * - Instant instrument switching (Piano / Organ / Guitar)
 * - Independent Melody / Chord Accompaniment / Metronome toggles (supports karaoke accompaniment-only mode!)
 * - Optional 1-bar visual & audio Count-In (`1 · 2 · 3 · 4`)
 * - Smooth 60fps `onFrame` callbacks for continuous playhead & horizontal scrolling note ribbon
 * - Instant touch-to-seek (`seekToMeasure`) and seamless A–B measure range looping
 */
export class PlaybackController {
  private score: Score | null = null;
  private timeline: PlaybackTimeline | null = null;
  private playing = false;
  private bpm = 84;
  private instrument: PlaybackInstrument = 'piano';
  private accompanimentStyle: AccompanimentStyle = 'block';
  private arpeggioPattern: ArpeggioPattern = 'up-down';
  private melodyGain = 1.0;
  private chordGain = 1.0;
  private playMelody = true;
  private playChords = true;
  private playMetronome = false;
  private loopRange: PlaybackLoopRange | null = null;

  private currentBeat = 0;
  private eventIndex = 0;
  private audioEventIndex = 0;
  private lastTickMs = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rafId: number | null = null;

  // Count-in phase state
  private inCountIn = false;
  private countInBeat = 0;
  private countInTotalBeats = 0;
  private countInEvents: CountInBeat[] = [];
  private countInIndex = 0;
  private pendingStartBeat = 0;

  private lastCursor: PlaybackCursor | null = null;
  private lastChordKey = '';
  private callbacks: PlaybackStatusCallbacks;

  constructor(callbacks: PlaybackStatusCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getTimeline(): PlaybackTimeline | null {
    return this.timeline;
  }

  public start(config: StartPlaybackConfig): void {
    this.stop(false);

    this.score = config.score;
    this.bpm = clampPlaybackBpm(config.bpm);
    this.instrument = config.instrument;
    this.accompanimentStyle = config.accompanimentStyle ?? 'block';
    this.arpeggioPattern = config.arpeggioPattern ?? 'up-down';
    this.melodyGain = config.melodyGain ?? 1.0;
    this.chordGain = config.chordGain ?? 1.0;
    this.playMelody = config.playMelody ?? true;
    this.playChords = config.playChords;
    this.playMetronome = config.playMetronome;
    this.loopRange = config.loopRange ?? null;

    warmUpAudio(this.instrument);

    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
      accompanimentStyle: this.accompanimentStyle,
      arpeggioPattern: this.arpeggioPattern,
      loopRange: this.loopRange,
      expandRepeats: true,
    });
    if (tl.totalBeats <= 0 || tl.events.length === 0) {
      this.callbacks.onStateChange?.(false);
      this.callbacks.onCursorChange?.(null);
      this.callbacks.onActiveChordChange?.(null);
      this.callbacks.onCountInChange?.(null);
      this.callbacks.onFrame?.(null);
      return;
    }

    this.timeline = tl;

    let initialBeat = 0;
    if (!this.loopRange && config.startMeasureIndex && config.startMeasureIndex > 0) {
      const targetBeat = tl.measureStartBeats[config.startMeasureIndex];
      if (targetBeat !== undefined) {
        initialBeat = targetBeat;
      }
    }

    this.playing = true;
    this.lastTickMs = nowMs();
    this.lastCursor = null;
    this.lastChordKey = '';
    this.callbacks.onStateChange?.(true);

    if (config.countIn) {
      const ci = buildCountInBeats(this.score.meter);
      this.inCountIn = true;
      this.countInBeat = 0;
      this.countInTotalBeats = ci.totalBeats;
      this.countInEvents = ci.beats;
      this.countInIndex = 0;
      this.pendingStartBeat = initialBeat;
      this.currentBeat = initialBeat;
      this.eventIndex = this.findEventIndexAtBeat(tl, initialBeat);
      this.audioEventIndex = this.eventIndex;

      // Position playhead cleanly at the starting note during count-in so singer sees beat 1 clearly
      const previewFrame = samplePlaybackFrame(tl, initialBeat);
      this.callbacks.onFrame?.(previewFrame);
      if (previewFrame) {
        this.emitChordIfChanged(previewFrame);
      }
      this.fireDueCountIn(0);
    } else {
      this.inCountIn = false;
      this.callbacks.onCountInChange?.(null);
      this.currentBeat = initialBeat;
      this.eventIndex = this.findEventIndexAtBeat(tl, initialBeat);
      this.audioEventIndex = this.eventIndex;
      this.fireDueEvents(this.currentBeat);
      this.emitFrame(this.currentBeat);
    }

    this.timer = setInterval(() => this.tickAudio(), 16);
    this.startFrameLoop();
  }

  public stop(notify = true): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const wasPlaying = this.playing;
    this.playing = false;
    this.inCountIn = false;
    this.lastCursor = null;
    this.lastChordKey = '';
    stopAllAudio();
    if (notify && wasPlaying) {
      this.callbacks.onCountInChange?.(null);
      this.callbacks.onCursorChange?.(null);
      this.callbacks.onActiveChordChange?.(null);
      this.callbacks.onFrame?.(null);
      this.callbacks.onStateChange?.(false);
    }
  }

  public setBpm(nextBpm: number): void {
    this.bpm = clampPlaybackBpm(nextBpm);
  }

  public setPlayMelody(enabled: boolean): void {
    this.playMelody = enabled;
  }

  public setPlayChords(enabled: boolean): void {
    this.playChords = enabled;
  }

  public setPlayMetronome(enabled: boolean): void {
    this.playMetronome = enabled;
  }

  public setArpeggioPattern(next: ArpeggioPattern): void {
    if (this.arpeggioPattern === next) return;
    this.arpeggioPattern = next;
    if (this.playing && this.score && this.accompanimentStyle === 'arpeggio') {
      this.rebuildTimelinePreservingPosition();
    }
  }

  public setVolumeBalance(melodyGain: number, chordGain: number): void {
    this.melodyGain = Math.max(0.2, Math.min(1.4, melodyGain));
    this.chordGain = Math.max(0.2, Math.min(1.4, chordGain));
  }

  public setAccompanimentStyle(next: AccompanimentStyle): void {
    if (this.accompanimentStyle === next) return;
    this.accompanimentStyle = next;
    if (this.playing && this.score) {
      this.rebuildTimelinePreservingPosition();
    }
  }

  public setInstrument(nextInstrument: PlaybackInstrument): void {
    if (this.instrument === nextInstrument) return;
    this.instrument = nextInstrument;
    warmUpAudio(nextInstrument);
    if (this.playing && this.score) {
      this.rebuildTimelinePreservingPosition();
    }
  }

  public setLoopRange(nextRange: PlaybackLoopRange | null): void {
    this.loopRange = nextRange;
    if (!this.playing || !this.score) return;
    stopAllAudio();
    this.inCountIn = false;
    this.callbacks.onCountInChange?.(null);

    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
      accompanimentStyle: this.accompanimentStyle,
      arpeggioPattern: this.arpeggioPattern,
      loopRange: this.loopRange,
      expandRepeats: true,
    });
    if (tl.totalBeats <= 0) {
      this.stop(true);
      return;
    }
    this.timeline = tl;
    const curMeasure = this.lastCursor?.measureIndex;
    const mapped = curMeasure !== undefined ? tl.measureStartBeats[curMeasure] : undefined;
    if (mapped !== undefined && this.currentBeat < tl.totalBeats) {
      this.eventIndex = this.findEventIndexAtBeat(tl, this.currentBeat);
      this.audioEventIndex = this.eventIndex;
    } else {
      this.currentBeat = 0;
      this.eventIndex = 0;
      this.audioEventIndex = 0;
      this.lastTickMs = nowMs();
      this.fireDueEvents(0);
      this.emitFrame(0);
    }
  }

  public updateScore(nextScore: Score): void {
    this.score = nextScore;
    if (this.playing) {
      stopAllAudio();
      this.rebuildTimelinePreservingPosition();
    }
  }

  public seekToMeasure(measureIndex: number): boolean {
    if (!this.playing || !this.timeline) return false;
    const targetBeat = this.timeline.measureStartBeats[measureIndex];
    if (targetBeat === undefined) return false;

    stopAllAudio();
    this.inCountIn = false;
    this.callbacks.onCountInChange?.(null);
    this.currentBeat = targetBeat;
    this.eventIndex = this.findEventIndexAtBeat(this.timeline, targetBeat);
    this.audioEventIndex = this.eventIndex;
    this.lastTickMs = nowMs();
    this.lastCursor = null;
    this.lastChordKey = '';
    this.fireDueEvents(this.currentBeat);
    this.emitFrame(this.currentBeat);
    return true;
  }

  private rebuildTimelinePreservingPosition(): void {
    if (!this.score) return;
    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
      accompanimentStyle: this.accompanimentStyle,
      arpeggioPattern: this.arpeggioPattern,
      loopRange: this.loopRange,
      expandRepeats: true,
    });
    if (tl.totalBeats <= 0) {
      this.stop(true);
      return;
    }
    this.timeline = tl;
    this.currentBeat = Math.min(this.currentBeat, Math.max(0, tl.totalBeats - 0.01));
    this.eventIndex = this.findEventIndexAtBeat(tl, this.currentBeat);
    this.emitFrame(this.currentBeat);
  }

  private findEventIndexAtBeat(tl: PlaybackTimeline, beat: number): number {
    const eps = 1e-4;
    let idx = 0;
    while (idx < tl.events.length && tl.events[idx].startBeat < beat - eps) {
      idx++;
    }
    return idx;
  }

  private startFrameLoop(): void {
    if (typeof requestAnimationFrame !== 'function') return;
    const loop = () => {
      if (!this.playing || !this.timeline) {
        this.rafId = null;
        return;
      }
      if (!this.inCountIn) {
        const dtSec = Math.max(0, Math.min(0.05, (nowMs() - this.lastTickMs) / 1000));
        const interpolatedBeat = this.currentBeat + dtSec * (this.bpm / 60);
        this.emitFrame(interpolatedBeat);
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private emitChordIfChanged(frame: PlaybackFrame): void {
    const key = `${frame.activeChordSymbol ?? ''}|${frame.activeChordMeasureIndex ?? -1}|${frame.activeChordEntryIndex ?? -1}|${frame.nextChordSymbol ?? ''}`;
    if (key === this.lastChordKey) return;
    this.lastChordKey = key;
    this.callbacks.onActiveChordChange?.({
      symbol: frame.activeChordSymbol,
      measureIndex: frame.activeChordMeasureIndex,
      entryIndex: frame.activeChordEntryIndex,
      nextSymbol: frame.nextChordSymbol,
    });
  }

  private emitFrame(beat: number): void {
    if (!this.timeline) return;
    const frame = samplePlaybackFrame(this.timeline, beat);
    this.callbacks.onFrame?.(frame);
    if (frame) {
      this.emitChordIfChanged(frame);
    }
  }

  private fireDueCountIn(ciBeat: number): void {
    const eps = 0.012;
    const total = this.countInEvents.length;
    while (
      this.countInIndex < total &&
      this.countInEvents[this.countInIndex].beatOffset <= ciBeat + eps
    ) {
      const item = this.countInEvents[this.countInIndex];
      this.countInIndex++;
      playMetronomeClick(item.accented);
      this.callbacks.onCountInChange?.({ beat: item.label, total });
    }
  }

  private tickAudio(): void {
    if (!this.playing || !this.timeline) return;

    const now = nowMs();
    const dtSec = Math.max(0, Math.min(0.15, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;
    const deltaBeats = dtSec * (this.bpm / 60);

    // Handle 1-measure count-in before starting score playback
    if (this.inCountIn) {
      this.countInBeat += deltaBeats;
      this.fireDueCountIn(this.countInBeat);
      if (this.countInBeat >= this.countInTotalBeats - 0.008) {
        const overflow = Math.max(0, this.countInBeat - this.countInTotalBeats);
        this.inCountIn = false;
        this.callbacks.onCountInChange?.(null);
        this.currentBeat = this.pendingStartBeat + overflow;
        this.fireDueEvents(this.currentBeat);
        this.emitFrame(this.currentBeat);
      }
      return;
    }

    this.currentBeat += deltaBeats;
    this.fireDueEvents(this.currentBeat);
    if (typeof requestAnimationFrame !== 'function') {
      this.emitFrame(this.currentBeat);
    }

    if (this.currentBeat >= this.timeline.totalBeats + 0.05) {
      if (this.loopRange) {
        this.currentBeat = 0;
        this.eventIndex = 0;
        this.audioEventIndex = 0;
      this.audioEventIndex = 0;
        this.lastCursor = null;
        this.lastChordKey = '';
        this.fireDueEvents(0);
        this.emitFrame(0);
      } else {
        if (this.timer !== null) {
          clearInterval(this.timer);
          this.timer = null;
        }
        if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        this.playing = false;
        this.lastCursor = null;
        this.lastChordKey = '';
        this.callbacks.onCountInChange?.(null);
        this.callbacks.onCursorChange?.(null);
        this.callbacks.onActiveChordChange?.(null);
        this.callbacks.onFrame?.(null);
        this.callbacks.onStateChange?.(false);
      }
    }
  }

  private fireDueEvents(beat: number): void {
    const tl = this.timeline;
    if (!tl) return;

    const msPerBeat = 60000 / this.bpm;
    const eps = 0.012;
    // Schedule audio 120ms ahead onto the native iOS / WebAudio clock so JS UI work never causes audio jitter
    const lookaheadBeats = 120 / msPerBeat;

    while (
      this.audioEventIndex < tl.events.length &&
      tl.events[this.audioEventIndex].startBeat <= beat + lookaheadBeats
    ) {
      const ev = tl.events[this.audioEventIndex];
      this.audioEventIndex++;
      if (ev.kind === 'cursor') continue;
      const delayMs = Math.max(0, (ev.startBeat - beat) * msPerBeat);

      if (ev.kind === 'melody') {
        if (this.playMelody) {
          const vel = Math.max(0.25, Math.min(1.0, ev.velocity * this.melodyGain));
          playMelodyNote(ev.midi, vel, this.instrument, ev.durationBeats * msPerBeat, delayMs);
        }
      } else if (ev.kind === 'chord') {
        if (this.playChords) {
          const vel = Math.max(0.25, Math.min(1.0, ev.velocity * this.chordGain));
          playAccompanimentChord(
            ev.midis,
            vel,
            this.instrument,
            ev.durationBeats * msPerBeat,
            ev.strumMs,
            delayMs,
          );
        }
      } else if (ev.kind === 'click') {
        if (this.playMetronome) {
          playMetronomeClick(ev.accented, delayMs);
        }
      }
    }

    // Fire visual cursor updates strictly on the actual current beat
    while (this.eventIndex < tl.events.length && tl.events[this.eventIndex].startBeat <= beat + eps) {
      const ev = tl.events[this.eventIndex];
      this.eventIndex++;

      if (ev.kind === 'cursor') {
        if (
          !this.lastCursor ||
          this.lastCursor.measureIndex !== ev.measureIndex ||
          this.lastCursor.entryIndex !== ev.entryIndex
        ) {
          this.lastCursor = { measureIndex: ev.measureIndex, entryIndex: ev.entryIndex };
          this.callbacks.onCursorChange?.(this.lastCursor);
        }
      }
    }
  }
}
