import { entryTicks } from './theory';
import type { Entry, Measure, Meter } from './types';

export type SecondaryBeamSegment = {
  from: number;
  to: number;
  stub?: 'left' | 'right';
};

export type BeamGroup = {
  indices: number[];
  stemUp: boolean;
  secondarySegments: SecondaryBeamSegment[];
  tuplet?: 3;
};

export type TupletBracket = {
  indices: number[];
  isBeamed: boolean;
  stemUp: boolean;
  number: 3;
};

export type HairpinSpan = {
  kind: 'cresc' | 'dim';
  startMeasure: number;
  startEntry: number;
  endMeasure: number;
  endEntry: number;
};

function beatGroupSize(meter: Meter): number {
  return meter === '6/8' ? 6 : 4;
}

function isBeamableNote(entry: Entry): boolean {
  return entry.pitch !== null && (entry.duration === 2 || entry.duration === 1);
}

function decideGroupStemUp(entries: Entry[], indices: number[]): boolean {
  // Standard engraving rule: farthest note from middle line (B4 = step 6) decides; tie goes down.
  let maxDist = -1;
  let signedExtreme = 0;
  let sum = 0;
  let count = 0;
  for (const idx of indices) {
    const pitch = entries[idx]?.pitch;
    if (!pitch) continue;
    const diff = pitch.step - 6;
    sum += diff;
    count++;
    const abs = Math.abs(diff);
    if (abs > maxDist) {
      maxDist = abs;
      signedExtreme = diff;
    } else if (abs === maxDist && diff !== signedExtreme) {
      signedExtreme = 0;
    }
  }
  if (count === 0) return true;
  if (signedExtreme !== 0) return signedExtreme < 0;
  return sum < 0;
}

function buildSecondarySegments(entries: Entry[], indices: number[]): SecondaryBeamSegment[] {
  const segments: SecondaryBeamSegment[] = [];
  let i = 0;
  while (i < indices.length) {
    if (entries[indices[i]].duration !== 1) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < indices.length && entries[indices[j + 1]].duration === 1) {
      j++;
    }
    if (j > i) {
      segments.push({ from: indices[i], to: indices[j] });
    } else {
      // Single 16th note inside a beam group (e.g. dotted 8th + 16th, or 16th + dotted 8th)
      const stub: 'left' | 'right' = i === indices.length - 1 ? 'left' : 'right';
      segments.push({ from: indices[i], to: indices[i], stub });
    }
    i = j + 1;
  }
  return segments;
}

/**
 * Automatically groups consecutive 1/8 and 1/16 notes (including dotted 1/8 + 1/16 and triplets)
 * into clean engraved beam groups aligned to musical beats.
 */
export function computeBeamGroups(entries: Entry[], meter: Meter): BeamGroup[] {
  const groupSize = beatGroupSize(meter);
  const groups: BeamGroup[] = [];

  // Compute start tick of every entry
  const starts: number[] = [];
  let elapsed = 0;
  for (let i = 0; i < entries.length; i++) {
    starts.push(elapsed);
    elapsed += entryTicks(entries[i]);
  }

  let current: number[] = [];
  let currentBeatBucket = -1;
  let currentTuplet: 3 | undefined = undefined;

  const flush = () => {
    if (current.length >= 2) {
      groups.push({
        indices: current,
        stemUp: decideGroupStemUp(entries, current),
        secondarySegments: buildSecondarySegments(entries, current),
        tuplet: currentTuplet,
      });
    }
    current = [];
    currentBeatBucket = -1;
    currentTuplet = undefined;
  };

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!isBeamableNote(entry)) {
      flush();
      continue;
    }

    const bucket = Math.floor((starts[i] + 1e-4) / groupSize);
    const entryTuplet = entry.tuplet;

    if (current.length === 0) {
      current = [i];
      currentBeatBucket = bucket;
      currentTuplet = entryTuplet;
      continue;
    }

    // Keep triplet runs of up to 3 beamable notes together even if floating-point tick crosses edge
    if (currentTuplet === 3 && entryTuplet === 3 && current.length < 3) {
      current.push(i);
      if (current.length === 3) {
        flush();
      }
      continue;
    }

    if (entryTuplet !== currentTuplet || bucket !== currentBeatBucket) {
      flush();
      current = [i];
      currentBeatBucket = bucket;
      currentTuplet = entryTuplet;
      continue;
    }

    current.push(i);
  }
  flush();

  return groups;
}

/**
 * Finds contiguous triplet groups (`tuplet === 3`) in a measure — supports both
 * 3-note beamed triplets, quarter-note triplets, and mixed rest + note triplets.
 */
export function computeTupletBrackets(
  entries: Entry[],
  beamGroups: BeamGroup[],
): TupletBracket[] {
  const brackets: TupletBracket[] = [];
  let i = 0;
  while (i < entries.length) {
    if (entries[i].tuplet !== 3) {
      i++;
      continue;
    }
    const group: number[] = [i];
    let j = i + 1;
    while (j < entries.length && entries[j].tuplet === 3 && group.length < 3) {
      group.push(j);
      j++;
    }
    if (group.length >= 2) {
      const matchingBeam = beamGroups.find(
        bg =>
          bg.indices.length === group.length &&
          bg.indices.every((idx, k) => idx === group[k]),
      );
      const stemUp = matchingBeam ? matchingBeam.stemUp : decideGroupStemUp(entries, group);
      brackets.push({
        indices: group,
        isBeamed: Boolean(matchingBeam),
        stemUp,
        number: 3,
      });
    }
    i = j;
  }
  return brackets;
}

/**
 * Matches crescendo / diminuendo hairpin start/end markers across measures.
 */
export function computeHairpinSpans(measures: Measure[]): HairpinSpan[] {
  const spans: HairpinSpan[] = [];
  let active: { kind: 'cresc' | 'dim'; startMeasure: number; startEntry: number } | null = null;

  for (let m = 0; m < measures.length; m++) {
    const entries = measures[m]?.entries ?? [];
    for (let e = 0; e < entries.length; e++) {
      const mark = entries[e].hairpin;
      if (!mark) continue;

      if (mark === 'cresc-start' || mark === 'dim-start') {
        if (active) {
          // Close previous unclosed hairpin at previous entry or end of its measure
          const prevEndMeasure = e > 0 ? m : Math.max(active.startMeasure, m - 1);
          const prevEntries = measures[prevEndMeasure]?.entries ?? [];
          const prevEndEntry =
            prevEndMeasure === m
              ? Math.max(0, e - 1)
              : Math.max(0, prevEntries.length - 1);
          spans.push({
            ...active,
            endMeasure: prevEndMeasure,
            endEntry: prevEndEntry,
          });
        }
        active = {
          kind: mark === 'cresc-start' ? 'cresc' : 'dim',
          startMeasure: m,
          startEntry: e,
        };
      } else if (mark === 'end' && active) {
        spans.push({
          ...active,
          endMeasure: m,
          endEntry: e,
        });
        active = null;
      }
    }
  }

  // If a hairpin was started without an explicit 'end', span it to the end of its own measure
  if (active) {
    const entries = measures[active.startMeasure]?.entries ?? [];
    spans.push({
      ...active,
      endMeasure: active.startMeasure,
      endEntry: Math.max(active.startEntry, entries.length - 1),
    });
  }

  return spans;
}
