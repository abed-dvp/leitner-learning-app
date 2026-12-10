import { describe, it, expect } from "vitest";
import { getTranslations, getDirection, localizePartOfSpeech } from "./index";

describe("Flash Review Localization & Direction", () => {
  it("provides correct language direction", () => {
    expect(getDirection("de")).toBe("ltr");
    expect(getDirection("en")).toBe("ltr");
    expect(getDirection("fa")).toBe("rtl");
  });

  it("German UI translations for Flash Review are complete and accurate", () => {
    const de = getTranslations("de");
    // Core bug example check: hint must be Hilfe
    expect(de.common.hint).toBe("Hilfe");
    expect(de.common.meaningPrefix).toBe("Bedeutung:");
    expect(de.flashcardLabels.primaryMeaning).toBe("Persische Bedeutung");
    expect(de.studySession.clickToReveal).toBe("Tippen, um die Rückseite anzuzeigen");

    // Flash Review setup & player UI
    expect(de.quickReview.setupTitle).toBe("Schnellwiederholung einrichten");
    expect(de.quickReview.cardSource).toBe("Kartenquelle");
    expect(de.quickReview.audioPlaylist).toBe("Audio-Wiedergabeeinstellungen");
    expect(de.quickReview.playWord).toBe("Deutsches Wort abspielen");
    expect(de.quickReview.playMeaning).toBe("Bedeutung abspielen");
    expect(de.quickReview.audioInterval).toBe("Pause zwischen Audio-Elementen");
    expect(de.quickReview.startReviewButton).toBe("Schnellwiederholung starten");
    expect(de.quickReview.nextCard).toBe("Nächste Karte");
    expect(de.quickReview.prevCard).toBe("Vorherige Karte");
    expect(de.quickReview.audioPlayingStatus).toBe("Audio wird abgespielt");
    expect(de.quickReview.countdownStatus).toBe("Countdown");
    expect(de.quickReview.starRating).toBe("Stern-Bewertung");
    expect(de.quickReview.playerCompleted).toBe("Schnellwiederholung abgeschlossen!");
    expect(de.quickReview.restartReview).toBe("Erneut wiederholen");
    expect(de.studySetup.wordMeaningMode).toBe("Wort (Bedeutung)");
  });

  it("English UI translations for Flash Review are complete and accurate", () => {
    const en = getTranslations("en");
    expect(en.common.hint).toBe("Hint");
    expect(en.common.meaningPrefix).toBe("Meaning:");
    expect(en.flashcardLabels.primaryMeaning).toBe("Persian Meaning");
    expect(en.studySession.clickToReveal).toBe("Tap to reveal the back");
    expect(en.addCard.suggestionUseExample).toBe("Use this example");

    expect(en.quickReview.setupTitle).toBe("Quick Review Setup");
    expect(en.quickReview.cardSource).toBe("Card Source");
    expect(en.quickReview.audioPlaylist).toBe("Audio Playlist Settings");
    expect(en.quickReview.playWord).toBe("Play German word");
    expect(en.quickReview.playMeaning).toBe("Play meaning");
    expect(en.quickReview.audioInterval).toBe("Interval between audio items");
    expect(en.quickReview.startReviewButton).toBe("Start Quick Review");
    expect(en.quickReview.nextCard).toBe("Next Card");
    expect(en.quickReview.prevCard).toBe("Previous Card");
    expect(en.quickReview.audioPlayingStatus).toBe("Audio playing");
    expect(en.quickReview.countdownStatus).toBe("Countdown");
    expect(en.quickReview.starRating).toBe("Star rating");
    expect(en.quickReview.playerCompleted).toBe("Quick Review Complete!");
    expect(en.quickReview.restartReview).toBe("Review Again");
    expect(en.studySetup.wordMeaningMode).toBe("Word (Meaning)");
  });

  it("Persian UI translations for Flash Review are complete and accurate", () => {
    const fa = getTranslations("fa");
    expect(fa.common.hint).toBe("راهنما");
    expect(fa.common.meaningPrefix).toBe("معنی:");
    expect(fa.flashcardLabels.primaryMeaning).toBe("معنی فارسی");
    expect(fa.studySession.clickToReveal).toBe("برای دیدن پشت کارت ضربه بزنید");

    expect(fa.quickReview.setupTitle).toBe("تنظیم مرور سریع");
    expect(fa.quickReview.cardSource).toBe("منبع کارت‌ها");
    expect(fa.quickReview.audioPlaylist).toBe("تنظیمات پخش صوت");
    expect(fa.quickReview.playWord).toBe("پخش واژه آلمانی");
    expect(fa.quickReview.playMeaning).toBe("پخش معنی");
    expect(fa.quickReview.audioInterval).toBe("فاصله بین پخش صوت‌ها");
    expect(fa.quickReview.startReviewButton).toBe("شروع مرور سریع");
    expect(fa.quickReview.nextCard).toBe("کارت بعدی");
    expect(fa.quickReview.prevCard).toBe("کارت قبلی");
    expect(fa.quickReview.audioPlayingStatus).toBe("در حال پخش صوت");
    expect(fa.quickReview.countdownStatus).toBe("شمارش معکوس");
    expect(fa.quickReview.starRating).toBe("امتیاز ستاره");
    expect(fa.quickReview.playerCompleted).toBe("مرور سریع به پایان رسید!");
    expect(fa.quickReview.restartReview).toBe("مرور دوباره");
    expect(fa.studySetup.wordMeaningMode).toBe("واژه (فارسی)");
    expect(fa.studySetup.wordMeaningPrompt).toBe("معنی‌اش می‌شود: ...؟");
  });

  it("Localizes parts of speech correctly per language", () => {
    expect(localizePartOfSpeech("Verb", "de")).toBe("Verb");
    expect(localizePartOfSpeech("Verb", "en")).toBe("Verb");
    expect(localizePartOfSpeech("Verb", "fa")).toBe("فعل");

    expect(localizePartOfSpeech("Nomen", "de")).toBe("Nomen");
    expect(localizePartOfSpeech("Nomen", "en")).toBe("Noun");
    expect(localizePartOfSpeech("Nomen", "fa")).toBe("اسم");

    expect(localizePartOfSpeech("فعل", "de")).toBe("Verb");
    expect(localizePartOfSpeech("فعل", "en")).toBe("Verb");
    expect(localizePartOfSpeech("فعل", "fa")).toBe("فعل");
  });
});
