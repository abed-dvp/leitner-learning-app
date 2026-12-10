import React, { useMemo } from "react";
import {
  getHighlightedGermanExampleSegments,
  type HighlightTarget,
} from "../../utils/germanExampleHighlighter";

export interface HighlightedGermanExampleProps {
  sentence: string;
  target: HighlightTarget | null | undefined;
  highlightPerfektAuxiliary?: boolean;
}

/**
 * Visually highlights the target German vocabulary word (or both parts of a separable verb)
 * inside a German example sentence using a theme-safe teal text color, and optionally
 * highlights conjugated "sein" Perfekt auxiliaries (bin, bist, ist, sind, seid) in yellow.
 *
 * Purely visual rendering: preserves exact sentence characters, punctuation, spacing,
 * and inherits surrounding typography without altering flashcard data or TTS text.
 */
export const HighlightedGermanExample: React.FC<HighlightedGermanExampleProps> = ({
  sentence,
  target,
  highlightPerfektAuxiliary = false,
}) => {
  const segments = useMemo(
    () =>
      getHighlightedGermanExampleSegments(
        sentence,
        target,
        highlightPerfektAuxiliary ? { highlightSeinAuxiliary: true } : undefined
      ),
    [
      sentence,
      target?.term,
      target?.canonicalForm,
      target?.partOfSpeech,
      target?.grammar,
      highlightPerfektAuxiliary,
    ]
  );

  if (!sentence) return null;

  return (
    <>
      {segments.map((segment, index) =>
        segment.auxiliaryHighlighted ? (
          <span
            key={index}
            data-aux-highlight="true"
            className="text-example-aux-highlight"
          >
            {segment.text}
          </span>
        ) : segment.highlighted ? (
          <span
            key={index}
            data-target-highlight="true"
            className="text-example-highlight"
          >
            {segment.text}
          </span>
        ) : (
          <React.Fragment key={index}>{segment.text}</React.Fragment>
        )
      )}
    </>
  );
};
