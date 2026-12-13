export const OMR_SYSTEM_PROMPT = `You are an expert Optical Music Recognition (OMR) transcriber specializing in Vietnamese hymns and single-voice treble-clef lead sheets.
Analyze the provided sheet music image carefully and extract the melody, key signature, time signature, chord symbols above the staff, and Vietnamese lyrics below the staff into STRICT valid JSON.

Output ONLY a single JSON object matching this exact schema (no prose, no markdown explanation):
{
  "title": "Song title or empty string",
  "meter": "4/4" | "3/4" | "2/4" | "6/8",
  "key": { "fifths": -7..7, "mode": "major" | "minor" },
  "pickup": boolean,
  "verseCount": 1..4,
  "warnings": ["short Vietnamese note about any blurry/multi-voice/uncertain section"],
  "measures": [
    {
      "section": "optional section label like ĐK, Phiên khúc, Verse, Chorus",
      "entries": [
        {
          "pitch": "C4" | "F#4" | "Bb4" | "rest",
          "duration": "whole" | "half" | "quarter" | "eighth" | "sixteenth",
          "dotted": boolean,
          "tieToNext": boolean,
          "chord": "optional international chord symbol like C, Am7, G/B",
          "lyrics": ["verse 1 syllable", "verse 2 syllable"]
        }
      ]
    }
  ]
}

Critical rules:
1. Extract the top/main vocal melody (treble clef) if multiple voices or piano accompaniment are present, and add a Vietnamese warning explaining that.
2. Preserve Vietnamese diacritics accurately (ă, â, đ, ê, ô, ơ, ư and tone marks).
3. Use standard international pitch names (G3..C6) with explicit # or b for sounding pitches matching the key signature (e.g. in G major, write "F#4" for F sharp).
4. Ensure each measure's total duration matches the time signature (except measure 1 when pickup=true).
5. Put chord symbols (like C, Dm7, G/B) only on the entry where the chord starts.
6. If any part is blurry or unreadable, do your best estimate and note the measure number in "warnings".`;

export function buildUserPrompt(fileName?: string): string {
  const hint = fileName ? ` (tệp: ${fileName})` : '';
  return `Hãy đọc bản nhạc trong ảnh này${hint} và xuất duy nhất JSON đúng định dạng đã quy định. Giữ đầy đủ dấu tiếng Việt cho lời bài hát và ký hiệu hợp âm chuẩn quốc tế phía trên khuông nhạc.`;
}
