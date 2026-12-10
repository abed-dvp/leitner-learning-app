export type CardRangeErrorCode =
  | "empty"
  | "not_positive_integer"
  | "from_greater_than_to"
  | "out_of_bounds"
  | "no_cards_available";

export interface CardRangeValidationResult {
  isValid: boolean;
  from: number | null;
  to: number | null;
  errorCode: CardRangeErrorCode | null;
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function normalizeDigitsForParsing(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const faIdx = PERSIAN_DIGITS.indexOf(ch);
    if (faIdx !== -1) {
      out += String(faIdx);
      continue;
    }
    const arIdx = ARABIC_DIGITS.indexOf(ch);
    if (arIdx !== -1) {
      out += String(arIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Strictly parses a user-entered string as a positive integer (>= 1).
 * Does not mutate or clamp the input; returns null for empty, zero, negative,
 * decimal, or non-numeric strings.
 */
export function parsePositiveIntegerInput(raw: string): number | null {
  const trimmed = normalizeDigitsForParsing(raw).trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) {
    return null;
  }
  return value;
}

/**
 * Validates raw string inputs for Quick Review card number range selection
 * without modifying the inputs.
 */
export function validateCardRange(
  fromInput: string,
  toInput: string,
  maxCardNumber: number
): CardRangeValidationResult {
  if (maxCardNumber <= 0) {
    return {
      isValid: false,
      from: null,
      to: null,
      errorCode: "no_cards_available",
    };
  }

  const fromTrimmed = fromInput.trim();
  const toTrimmed = toInput.trim();

  if (fromTrimmed === "" || toTrimmed === "") {
    return {
      isValid: false,
      from: parsePositiveIntegerInput(fromInput),
      to: parsePositiveIntegerInput(toInput),
      errorCode: "empty",
    };
  }

  const from = parsePositiveIntegerInput(fromInput);
  const to = parsePositiveIntegerInput(toInput);

  if (from === null || to === null) {
    return {
      isValid: false,
      from,
      to,
      errorCode: "not_positive_integer",
    };
  }

  if (from > to) {
    return {
      isValid: false,
      from,
      to,
      errorCode: "from_greater_than_to",
    };
  }

  if (from < 1 || to > maxCardNumber) {
    return {
      isValid: false,
      from,
      to,
      errorCode: "out_of_bounds",
    };
  }

  return {
    isValid: true,
    from,
    to,
    errorCode: null,
  };
}
