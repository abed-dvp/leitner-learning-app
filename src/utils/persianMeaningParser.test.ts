import { describe, it, expect } from "vitest";
import {
  parsePersianMeanings,
  removePersianMeaningAt,
  canDeletePersianMeaning,
} from "./persianMeaningParser";

describe("persianMeaningParser", () => {
  it("parses Persian comma-separated meanings while preserving each full explanation", () => {
    const raw = "تحویل دادن، فرستادن کالا به مقصد مورد نظر";
    const segments = parsePersianMeanings(raw);

    expect(segments).toHaveLength(2);
    expect(segments[0].text).toBe("تحویل دادن");
    expect(segments[0].separatorAfter).toBe("، ");
    expect(segments[1].text).toBe("فرستادن کالا به مقصد مورد نظر");
    expect(segments[1].separatorAfter).toBe("");
  });

  it("does NOT split commas inside parentheses, brackets, or guillemets", () => {
    const raw = "پست کردن (نامه، بسته)، تسلیم شدن، «مثالی، داخل گیومه»";
    const segments = parsePersianMeanings(raw);

    expect(segments).toHaveLength(3);
    expect(segments[0].text).toBe("پست کردن (نامه، بسته)");
    expect(segments[1].text).toBe("تسلیم شدن");
    expect(segments[2].text).toBe("«مثالی، داخل گیومه»");
  });

  it("does NOT split on Persian conjunctions like 'و' or tight slashes inside a single explanation", () => {
    const raw = "به استقبال آمدن، راه آمدن و کنار آمدن در قیمت یا شرایط، ارسال کالا/محصول";
    const segments = parsePersianMeanings(raw);

    expect(segments).toHaveLength(3);
    expect(segments[0].text).toBe("به استقبال آمدن");
    expect(segments[1].text).toBe("راه آمدن و کنار آمدن در قیمت یا شرایط");
    expect(segments[2].text).toBe("ارسال کالا/محصول");
  });

  it("supports ASCII comma, semicolon, newline, and spaced slash separators", () => {
    expect(parsePersianMeanings("معنی اول, معنی دوم").map((s) => s.text)).toEqual([
      "معنی اول",
      "معنی دوم",
    ]);
    expect(parsePersianMeanings("معنی اول؛ معنی دوم").map((s) => s.text)).toEqual([
      "معنی اول",
      "معنی دوم",
    ]);
    expect(parsePersianMeanings("معنی اول\nمعنی دوم").map((s) => s.text)).toEqual([
      "معنی اول",
      "معنی دوم",
    ]);
    expect(parsePersianMeanings("رفتن / حرکت کردن").map((s) => s.text)).toEqual([
      "رفتن",
      "حرکت کردن",
    ]);
  });

  it("removes only the targeted meaning and preserves remaining meanings and order", () => {
    const raw = "تصور، احساس اولیه، اثر";

    // Remove first
    const r0 = removePersianMeaningAt(raw, 0);
    expect(r0.changed).toBe(true);
    expect(r0.removedText).toBe("تصور");
    expect(r0.nextMeaning).toBe("احساس اولیه، اثر");
    expect(r0.remainingCount).toBe(2);

    // Remove middle
    const r1 = removePersianMeaningAt(raw, 1);
    expect(r1.changed).toBe(true);
    expect(r1.removedText).toBe("احساس اولیه");
    expect(r1.nextMeaning).toBe("تصور، اثر");
    expect(r1.remainingCount).toBe(2);

    // Remove last
    const r2 = removePersianMeaningAt(raw, 2);
    expect(r2.changed).toBe(true);
    expect(r2.removedText).toBe("اثر");
    expect(r2.nextMeaning).toBe("تصور، احساس اولیه");
    expect(r2.remainingCount).toBe(2);
  });

  it("removes one of two meanings cleanly leaving no dangling comma", () => {
    const raw = "تحویل دادن، فرستادن کالا به مقصد مورد نظر";

    const delSecond = removePersianMeaningAt(raw, 1);
    expect(delSecond.changed).toBe(true);
    expect(delSecond.nextMeaning).toBe("تحویل دادن");
    expect(delSecond.remainingCount).toBe(1);

    const delFirst = removePersianMeaningAt(raw, 0);
    expect(delFirst.changed).toBe(true);
    expect(delFirst.nextMeaning).toBe("فرستادن کالا به مقصد مورد نظر");
    expect(delFirst.remainingCount).toBe(1);
  });

  it("prevents deleting the last remaining meaning", () => {
    const single = "تحویل دادن";
    expect(canDeletePersianMeaning(single)).toBe(false);

    const result = removePersianMeaningAt(single, 0);
    expect(result.changed).toBe(false);
    expect(result.nextMeaning).toBe(single);
    expect(result.removedText).toBeNull();
    expect(result.remainingCount).toBe(1);
  });

  it("ignores trailing commas and treats single effective meaning as non-deletable", () => {
    const withTrailing = "تحویل دادن، ";
    expect(parsePersianMeanings(withTrailing)).toHaveLength(1);
    expect(canDeletePersianMeaning(withTrailing)).toBe(false);
    expect(removePersianMeaningAt(withTrailing, 0).changed).toBe(false);
  });
});
