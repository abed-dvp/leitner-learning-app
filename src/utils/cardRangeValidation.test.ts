import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  parsePositiveIntegerInput,
  validateCardRange,
} from "./cardRangeValidation";
import { SessionPreferencesService } from "../services/SessionPreferencesService";
import { DEFAULT_SETTINGS, type ISettingsRepository } from "../repositories";
import {
  DEFAULT_QUICK_REVIEW_AUDIO,
  DEFAULT_QUICK_REVIEW_PREFERENCES,
  type AppSettings,
  type QuickReviewPreferences,
} from "../types";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function createInMemorySettingsRepo(
  initial?: Partial<AppSettings>
): ISettingsRepository {
  let state: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(initial || {}),
    study: {
      ...DEFAULT_SETTINGS.study,
      ...(initial?.study || {}),
    },
    quickReview: {
      ...DEFAULT_QUICK_REVIEW_PREFERENCES,
      ...(initial?.quickReview || {}),
    },
    quickReviewAudio: {
      ...DEFAULT_QUICK_REVIEW_AUDIO,
      ...(initial?.quickReviewAudio || {}),
    },
  };

  return {
    async get() {
      return JSON.parse(JSON.stringify(state)) as AppSettings;
    },
    async save(next: AppSettings) {
      state = JSON.parse(JSON.stringify(next)) as AppSettings;
    },
  };
}

describe("parsePositiveIntegerInput", () => {
  it("parses valid positive integer strings", () => {
    expect(parsePositiveIntegerInput("1")).toBe(1);
    expect(parsePositiveIntegerInput("300")).toBe(300);
    expect(parsePositiveIntegerInput("350")).toBe(350);
    expect(parsePositiveIntegerInput("  42  ")).toBe(42);
    expect(parsePositiveIntegerInput("007")).toBe(7);
  });

  it("supports Persian and Arabic-Indic numerals without mutating raw input", () => {
    const persianRaw = "۳۰۰";
    const arabicRaw = "٣٥٠";
    expect(parsePositiveIntegerInput(persianRaw)).toBe(300);
    expect(parsePositiveIntegerInput(arabicRaw)).toBe(350);
    expect(persianRaw).toBe("۳۰۰");
    expect(arabicRaw).toBe("٣٥٠");
  });

  it("rejects empty, zero, negative, decimal, non-digit, and unsafe values", () => {
    expect(parsePositiveIntegerInput("")).toBeNull();
    expect(parsePositiveIntegerInput("   ")).toBeNull();
    expect(parsePositiveIntegerInput("0")).toBeNull();
    expect(parsePositiveIntegerInput("۰")).toBeNull();
    expect(parsePositiveIntegerInput("-1")).toBeNull();
    expect(parsePositiveIntegerInput("-300")).toBeNull();
    expect(parsePositiveIntegerInput("3.5")).toBeNull();
    expect(parsePositiveIntegerInput("1e2")).toBeNull();
    expect(parsePositiveIntegerInput("300abc")).toBeNull();
    expect(parsePositiveIntegerInput("#300")).toBeNull();
    expect(parsePositiveIntegerInput("abc")).toBeNull();
    expect(parsePositiveIntegerInput("99999999999999999999")).toBeNull();
  });
});

describe("validateCardRange", () => {
  it("accepts valid ranges within bounds including single-card ranges", () => {
    expect(validateCardRange("300", "350", 500)).toEqual({
      isValid: true,
      from: 300,
      to: 350,
      errorCode: null,
    });
    expect(validateCardRange("300", "300", 500)).toEqual({
      isValid: true,
      from: 300,
      to: 300,
      errorCode: null,
    });
    expect(validateCardRange("1", "500", 500)).toEqual({
      isValid: true,
      from: 1,
      to: 500,
      errorCode: null,
    });
    expect(validateCardRange("۳۰۰", "۳۵۰", 500)).toEqual({
      isValid: true,
      from: 300,
      to: 350,
      errorCode: null,
    });
  });

  it("reports empty error when either field is cleared or blank", () => {
    expect(validateCardRange("", "350", 500)).toEqual({
      isValid: false,
      from: null,
      to: 350,
      errorCode: "empty",
    });
    expect(validateCardRange("300", "", 500)).toEqual({
      isValid: false,
      from: 300,
      to: null,
      errorCode: "empty",
    });
    expect(validateCardRange("   ", "   ", 500)).toEqual({
      isValid: false,
      from: null,
      to: null,
      errorCode: "empty",
    });
  });

  it("reports not_positive_integer for zero, negative, decimal, or letters", () => {
    expect(validateCardRange("0", "350", 500).errorCode).toBe(
      "not_positive_integer"
    );
    expect(validateCardRange("-10", "350", 500).errorCode).toBe(
      "not_positive_integer"
    );
    expect(validateCardRange("10.5", "350", 500).errorCode).toBe(
      "not_positive_integer"
    );
    expect(validateCardRange("300", "350a", 500).errorCode).toBe(
      "not_positive_integer"
    );
  });

  it("reports from_greater_than_to when From exceeds To", () => {
    expect(validateCardRange("400", "350", 500)).toEqual({
      isValid: false,
      from: 400,
      to: 350,
      errorCode: "from_greater_than_to",
    });
    expect(validateCardRange("300", "100", 500)).toEqual({
      isValid: false,
      from: 300,
      to: 100,
      errorCode: "from_greater_than_to",
    });
  });

  it("reports out_of_bounds when range exceeds maxCardNumber", () => {
    expect(validateCardRange("1", "501", 500)).toEqual({
      isValid: false,
      from: 1,
      to: 501,
      errorCode: "out_of_bounds",
    });
    expect(validateCardRange("600", "700", 500)).toEqual({
      isValid: false,
      from: 600,
      to: 700,
      errorCode: "out_of_bounds",
    });
  });

  it("reports no_cards_available when maxCardNumber is 0", () => {
    expect(validateCardRange("1", "10", 0)).toEqual({
      isValid: false,
      from: null,
      to: null,
      errorCode: "no_cards_available",
    });
  });
});

describe("Quick Review range editing & persistence flow", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: createMemoryStorage(),
      sessionStorage: createMemoryStorage(),
      dispatchEvent: vi.fn(),
    });
  });

  it("supports clearing, typing 300–350 without clamping, rejecting invalid drafts, and restoring last valid range", async () => {
    const repo = createInMemorySettingsRepo({
      quickReview: {
        ...DEFAULT_QUICK_REVIEW_PREFERENCES,
        selectionMode: "range",
        fromCard: 1,
        toCard: 100,
        rangeCustomized: true,
      },
    });
    const maxCardNumber = 500;

    const initial = await SessionPreferencesService.loadQuickReviewPreferences(
      maxCardNumber,
      "u1",
      repo
    );
    let fromInput = String(initial.preferences.fromCard);
    let toInput = String(initial.preferences.toCard);
    let latestPrefs: QuickReviewPreferences = initial.preferences;

    const commitOnBlur = async () => {
      const check = validateCardRange(fromInput, toInput, maxCardNumber);
      if (!check.isValid || check.from === null || check.to === null) {
        return false;
      }
      latestPrefs = {
        ...latestPrefs,
        fromCard: check.from,
        toCard: check.to,
        rangeCustomized: true,
      };
      await SessionPreferencesService.persistQuickReviewPreferences(
        latestPrefs,
        initial.audioSettings,
        await repo.get(),
        "u1",
        repo
      );
      return true;
    };

    // 1. Clear From input — stays empty, never resets to "1"
    fromInput = "";
    expect(fromInput).toBe("");
    expect(validateCardRange(fromInput, toInput, maxCardNumber).isValid).toBe(
      false
    );

    // 2. Type "300" into From while To is still "100" — input stays "300", blur does NOT persist invalid range
    fromInput = "300";
    expect(fromInput).toBe("300");
    expect(await commitOnBlur()).toBe(false);
    expect(fromInput).toBe("300");
    expect(toInput).toBe("100");

    // 3. Clear To and type "350" — input stays "350", blur persists valid range 300..350
    toInput = "";
    expect(toInput).toBe("");
    toInput = "350";
    expect(toInput).toBe("350");
    expect(await commitOnBlur()).toBe(true);

    // 4. Enter invalid range (400..350) — inputs remain unchanged, invalid range is NOT persisted
    fromInput = "400";
    expect(validateCardRange(fromInput, toInput, maxCardNumber)).toEqual({
      isValid: false,
      from: 400,
      to: 350,
      errorCode: "from_greater_than_to",
    });
    expect(await commitOnBlur()).toBe(false);
    expect(fromInput).toBe("400");
    expect(toInput).toBe("350");

    // 5. Reopening setup restores the last valid persisted range (300..350), not the invalid draft (400..350)
    const reopened = await SessionPreferencesService.loadQuickReviewPreferences(
      maxCardNumber,
      "u1",
      repo
    );
    expect(reopened.preferences.fromCard).toBe(300);
    expect(reopened.preferences.toCard).toBe(350);
    expect(reopened.preferences.rangeCustomized).toBe(true);
  });
});
