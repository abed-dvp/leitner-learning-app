export interface ParsedMeaningSegment {
  index: number;
  text: string;
  separatorAfter: string;
}

export interface RemoveMeaningResult {
  changed: boolean;
  nextMeaning: string;
  removedText: string | null;
  remainingCount: number;
}

const OPENING_DELIMITERS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "«": "»",
  "（": "）",
  "{": "}",
};

const CLOSING_DELIMITERS = new Set(Object.values(OPENING_DELIMITERS));

/**
 * Splits a Persian meaning string into individual top-level meanings while
 * preserving exact separator strings and never splitting inside parentheses,
 * brackets, guillemets, or quotes (so single explanations stay intact).
 */
export function parsePersianMeanings(raw: string): ParsedMeaningSegment[] {
  if (!raw || typeof raw !== "string") return [];

  const segments: { rawText: string; separatorAfter: string }[] = [];
  const stack: string[] = [];
  let inDoubleQuotes = false;

  let currentStart = 0;
  let i = 0;
  const len = raw.length;

  const pushSegment = (endIndex: number, separator: string) => {
    const piece = raw.slice(currentStart, endIndex).trim();
    if (piece.length > 0) {
      segments.push({ rawText: piece, separatorAfter: separator });
    }
  };

  while (i < len) {
    const ch = raw[i];

    // Handle quote toggling
    if (ch === '"') {
      inDoubleQuotes = !inDoubleQuotes;
      i += 1;
      continue;
    }

    // Track nested brackets / parentheses / guillemets so we never split inside them
    if (!inDoubleQuotes) {
      if (OPENING_DELIMITERS[ch]) {
        stack.push(OPENING_DELIMITERS[ch]);
        i += 1;
        continue;
      }
      if (CLOSING_DELIMITERS.has(ch) && stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        i += 1;
        continue;
      }
    }

    // Only recognize meaning separators at top nesting level
    if (stack.length === 0 && !inDoubleQuotes) {
      // 1. Persian/ASCII comma or semicolon: ، , ؛ ;
      if (ch === "،" || ch === "," || ch === "؛" || ch === ";") {
        // Consume any trailing horizontal spaces (and repeated redundant commas/semicolons)
        let sepEnd = i + 1;
        while (sepEnd < len && (raw[sepEnd] === " " || raw[sepEnd] === "\t")) {
          sepEnd += 1;
        }
        const sepStr = raw.slice(i, sepEnd);
        pushSegment(i, sepStr);
        currentStart = sepEnd;
        i = sepEnd;
        continue;
      }

      // 2. Newline separator
      if (ch === "\n" || ch === "\r") {
        let sepEnd = i + 1;
        if (ch === "\r" && raw[sepEnd] === "\n") {
          sepEnd += 1;
        }
        while (sepEnd < len && (raw[sepEnd] === " " || raw[sepEnd] === "\t")) {
          sepEnd += 1;
        }
        const sepStr = raw.slice(i, sepEnd);
        pushSegment(i, sepStr);
        currentStart = sepEnd;
        i = sepEnd;
        continue;
      }

      // 3. Spaced slash or pipe separator: " / " or " | " or "|"
      // Avoid splitting tight slashes like "کالا/خدمات" or "و/یا" inside a single explanation
      if (ch === "|") {
        let sepStart = i;
        while (sepStart > currentStart && (raw[sepStart - 1] === " " || raw[sepStart - 1] === "\t")) {
          sepStart -= 1;
        }
        let sepEnd = i + 1;
        while (sepEnd < len && (raw[sepEnd] === " " || raw[sepEnd] === "\t")) {
          sepEnd += 1;
        }
        const sepStr = raw.slice(sepStart, sepEnd);
        pushSegment(sepStart, sepStr);
        currentStart = sepEnd;
        i = sepEnd;
        continue;
      }

      if (ch === "/") {
        const hasSpaceBefore = i > currentStart && (raw[i - 1] === " " || raw[i - 1] === "\t");
        const hasSpaceAfter = i + 1 < len && (raw[i + 1] === " " || raw[i + 1] === "\t");
        if (hasSpaceBefore && hasSpaceAfter) {
          let sepStart = i;
          while (sepStart > currentStart && (raw[sepStart - 1] === " " || raw[sepStart - 1] === "\t")) {
            sepStart -= 1;
          }
          let sepEnd = i + 1;
          while (sepEnd < len && (raw[sepEnd] === " " || raw[sepEnd] === "\t")) {
            sepEnd += 1;
          }
          const sepStr = raw.slice(sepStart, sepEnd);
          pushSegment(sepStart, sepStr);
          currentStart = sepEnd;
          i = sepEnd;
          continue;
        }
      }
    }

    i += 1;
  }

  // Final trailing segment
  if (currentStart < len) {
    const tail = raw.slice(currentStart).trim();
    if (tail.length > 0) {
      segments.push({ rawText: tail, separatorAfter: "" });
    }
  }

  // Clear any dangling separator on the final valid segment
  return segments.map((seg, idx) => ({
    index: idx,
    text: seg.rawText,
    separatorAfter: idx < segments.length - 1 ? seg.separatorAfter || "، " : "",
  }));
}

/**
 * Returns true if the meaning text has more than one distinct meaning so at least
 * one meaning can safely remain after deleting one.
 */
export function canDeletePersianMeaning(raw: string): boolean {
  return parsePersianMeanings(raw).length > 1;
}

/**
 * Removes a single meaning at `indexToRemove` while preserving remaining meanings,
 * their order, and separator formatting. Never deletes the last remaining meaning.
 */
export function removePersianMeaningAt(
  raw: string,
  indexToRemove: number
): RemoveMeaningResult {
  const segments = parsePersianMeanings(raw);

  if (
    segments.length <= 1 ||
    indexToRemove < 0 ||
    indexToRemove >= segments.length
  ) {
    return {
      changed: false,
      nextMeaning: raw,
      removedText: null,
      remainingCount: segments.length,
    };
  }

  const removedText = segments[indexToRemove].text;
  const remaining = segments.filter((_, idx) => idx !== indexToRemove);

  let rebuilt = "";
  for (let i = 0; i < remaining.length; i++) {
    rebuilt += remaining[i].text;
    if (i < remaining.length - 1) {
      rebuilt += remaining[i].separatorAfter || "، ";
    }
  }

  return {
    changed: true,
    nextMeaning: rebuilt.trim(),
    removedText,
    remainingCount: remaining.length,
  };
}
