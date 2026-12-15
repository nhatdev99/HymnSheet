import {
  buildPlaybackTimeline,
  PlaybackCursor,
  PlaybackTimeline,
} from '../music/playback';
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

export type PlaybackStatusCallbacks = {
  onStateChange?: (playing: boolean) => void;
  onCursorChange?: (cursor: PlaybackCursor | null) => void;
};

export type StartPlaybackConfig = {
  score: Score;
  bpm: number;
  instrument: PlaybackInstrument;
  playChords: boolean;
  playMetronome: boolean;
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
 * Real-time drift-free music playback controller supporting:
 * - Live tempo changes (40–200 BPM) without stopping
 * - Instant instrument switching (Piano / Organ / Guitar) with re-realized accompaniment
 * - Instant chord & metronome toggling
 * - Instant touch-to-seek (`seekToMeasure`)
 * - Seamless A–B measure range looping
 * - Live score updates (e.g. semitone transposition in Performance mode)
 */
export class PlaybackController {
  private score: Score | null = null;
  private timeline: PlaybackTimeline | null = null;
  private playing = false;
  private bpm = 84;
  private instrument: PlaybackInstrument = 'piano';
  private playChords = true;
  private playMetronome = false;
  private loopRange: PlaybackLoopRange | null = null;

  private currentBeat = 0;
  private eventIndex = 0;
  private lastTickMs = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastCursor: PlaybackCursor | null = null;
  private callbacks: PlaybackStatusCallbacks;

  constructor(callbacks: PlaybackStatusCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public start(config: StartPlaybackConfig): void {
    this.stop(false);

    this.score = config.score;
    this.bpm = clampPlaybackBpm(config.bpm);
    this.instrument = config.instrument;
    this.playChords = config.playChords;
    this.playMetronome = config.playMetronome;
    this.loopRange = config.loopRange ?? null;

    warmUpAudio(this.instrument);

    // Build full timeline (or loop range timeline) so touch-to-seek can jump to any measure cleanly!
    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
      loopRange: this.loopRange,
      expandRepeats: true,
    });
    if (tl.totalBeats <= 0 || tl.events.length === 0) {
      this.callbacks.onStateChange?.(false);
      this.callbacks.onCursorChange?.(null);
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

    this.currentBeat = initialBeat;
    this.eventIndex = this.findEventIndexAtBeat(tl, initialBeat);
    this.playing = true;
    this.lastTickMs = nowMs();
    this.lastCursor = null;

    this.callbacks.onStateChange?.(true);
    this.fireDueEvents(this.currentBeat);

    this.timer = setInterval(() => this.tick(), 18);
  }

  public stop(notify = true): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const wasPlaying = this.playing;
    this.playing = false;
    this.lastCursor = null;
    stopAllAudio();
    if (notify && wasPlaying) {
      this.callbacks.onCursorChange?.(null);
      this.callbacks.onStateChange?.(false);
    }
  }

  public setBpm(nextBpm: number): void {
    this.bpm = clampPlaybackBpm(nextBpm);
  }

  public setPlayChords(enabled: boolean): void {
    this.playChords = enabled;
  }

  public setPlayMetronome(enabled: boolean): void {
    this.playMetronome = enabled;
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
    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
      loopRange: this.loopRange,
      expandRepeats: true,
    });
    if (tl.totalBeats <= 0) {
      this.stop(true);
      return;
    }
    this.timeline = tl;
    // Keep position if inside new loop range, otherwise jump cleanly to start of loop
    const curMeasure = this.lastCursor?.measureIndex;
    const mapped = curMeasure !== undefined ? tl.measureStartBeats[curMeasure] : undefined;
    if (mapped !== undefined && this.currentBeat < tl.totalBeats) {
      this.eventIndex = this.findEventIndexAtBeat(tl, this.currentBeat);
    } else {
      this.currentBeat = 0;
      this.eventIndex = 0;
      this.lastTickMs = nowMs();
      this.fireDueEvents(0);
    }
  }

  /**
   * Updates the underlying score while playing (e.g. live transposition ±½ in PerformanceScreen)
   * without stopping playback.
   */
  public updateScore(nextScore: Score): void {
    this.score = nextScore;
    if (this.playing) {
      stopAllAudio();
      this.rebuildTimelinePreservingPosition();
    }
  }

  /**
   * Instantly jumps playback to the given measure index (touch-to-seek while playing).
   */
  public seekToMeasure(measureIndex: number): boolean {
    if (!this.playing || !this.timeline) return false;
    const targetBeat = this.timeline.measureStartBeats[measureIndex];
    if (targetBeat === undefined) return false;

    stopAllAudio();
    this.currentBeat = targetBeat;
    this.eventIndex = this.findEventIndexAtBeat(this.timeline, targetBeat);
    this.lastTickMs = nowMs();
    this.lastCursor = null;
    this.fireDueEvents(this.currentBeat);
    return true;
  }

  private rebuildTimelinePreservingPosition(): void {
    if (!this.score) return;
    const tl = buildPlaybackTimeline(this.score, {
      instrument: this.instrument,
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
  }

  private findEventIndexAtBeat(tl: PlaybackTimeline, beat: number): number {
    const eps = 1e-4;
    let idx = 0;
    while (idx < tl.events.length && tl.events[idx].startBeat < beat - eps) {
      idx++;
    }
    return idx;
  }

  private tick(): void {
    if (!this.playing || !this.timeline) return;

    const now = nowMs();
    const dtSec = Math.max(0, Math.min(0.15, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.currentBeat += dtSec * (this.bpm / 60);
    this.fireDueEvents(this.currentBeat);

    if (this.currentBeat >= this.timeline.totalBeats + 0.05) {
      if (this.loopRange) {
        // Seamless A-B section repeat!
        this.currentBeat = 0;
        this.eventIndex = 0;
        this.lastCursor = null;
        this.fireDueEvents(0);
      } else {
        // Let final chord/note ring briefly, then cleanly reset UI state without cutting decay abruptly
        if (this.timer !== null) {
          clearInterval(this.timer);
          this.timer = null;
        }
        this.playing = false;
        this.lastCursor = null;
        this.callbacks.onCursorChange?.(null);
        this.callbacks.onStateChange?.(false);
      }
    }
  }

  private fireDueEvents(beat: number): void {
    const tl = this.timeline;
    if (!tl) return;

    const msPerBeat = 60000 / this.bpm;
    const eps = 0.012;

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
      } else if (ev.kind === 'melody') {
        playMelodyNote(ev.midi, ev.velocity, this.instrument, ev.durationBeats * msPerBeat);
      } else if (ev.kind === 'chord') {
        if (this.playChords) {
          playAccompanimentChord(
            ev.midis,
            ev.velocity,
            this.instrument,
            ev.durationBeats * msPerBeat,
            ev.strumMs,
          );
        }
      } else if (ev.kind === 'click') {
        if (this.playMetronome) {
          playMetronomeClick(ev.accented);
        }
      }
    }
  }
}
