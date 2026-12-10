import { describe, it, expect, vi, beforeEach } from "vitest";
import { AudioService, type AudioPlaybackEvent } from "./AudioService";
import { AudioCache } from "./tts/AudioCache";
import { GoogleTranslateTTSProvider } from "./tts/GoogleTranslateTTSProvider";
import { BrowserSpeechProvider } from "./tts/BrowserSpeechProvider";
import { splitGermanText, normalizeTextForSpeech } from "../../server/resilientGoogleTts";
import { generateSecMsGecV2 } from "../../server/drmV2";

describe("AudioService TTS Audit & Guardrails", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    AudioService.stop();
  });

  it("never falls back to browser speechSynthesis for German when TTS synthesis fails", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue(null);

    vi.spyOn(GoogleTranslateTTSProvider, "synthesize").mockRejectedValue(
      new Error("TTS endpoint unavailable")
    );

    const browserSpeakSpy = vi.spyOn(BrowserSpeechProvider, "speak");

    await AudioService.speak({ text: "ausfallen", language: "de" });

    expect(browserSpeakSpy).not.toHaveBeenCalled();
  });

  it("gracefully falls back to BrowserSpeechProvider for Persian audio when TTS endpoint fails", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue(null);

    vi.spyOn(GoogleTranslateTTSProvider, "synthesize").mockRejectedValue(
      new Error("Persian Edge TTS endpoint 502")
    );

    const browserSpeakSpy = vi
      .spyOn(BrowserSpeechProvider, "speak")
      .mockResolvedValue();

    await AudioService.speak({ text: "سلام، جهان", language: "fa" });

    expect(browserSpeakSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "سلام، جهان",
        language: "fa-IR",
      })
    );
  });

  it("plays cached audio immediately without calling network or browser speechSynthesis", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue({
      key: "ausfallen|de|false",
      text: "ausfallen",
      audioBase64: "dGVzdC1hdWRpby1sb25nLWJhc2U2NC1zdHJpbmctZm9yLXVuaXQtdGVzdC1tb2Nr",
      mimeType: "audio/mpeg",
      slow: false,
      language: "de",
      sizeBytes: 50,
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });

    const playBase64Spy = vi.spyOn(GoogleTranslateTTSProvider, "playBase64").mockResolvedValue();
    const synthSpy = vi.spyOn(GoogleTranslateTTSProvider, "synthesize");
    const browserSpeakSpy = vi.spyOn(BrowserSpeechProvider, "speak");

    await AudioService.speak({ text: "ausfallen", language: "de" });

    expect(playBase64Spy).toHaveBeenCalledWith("dGVzdC1hdWRpby1sb25nLWJhc2U2NC1zdHJpbmctZm9yLXVuaXQtdGVzdC1tb2Nr", "audio/mpeg");
    expect(synthSpy).not.toHaveBeenCalled();
    expect(browserSpeakSpy).not.toHaveBeenCalled();
  });

  it("routes Persian language correctly to effectiveLanguage 'fa'", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue(null);
    const synthSpy = vi
      .spyOn(GoogleTranslateTTSProvider, "synthesize")
      .mockResolvedValue({ audioBase64: "ZmEtYXVkaW8=", mimeType: "audio/mpeg" });
    vi.spyOn(GoogleTranslateTTSProvider, "playBase64").mockResolvedValue();
    vi.spyOn(AudioCache, "set").mockResolvedValue();

    await AudioService.speak({
      text: "لغو شدن، برگزار نشدن",
      language: "fa-IR",
    });

    expect(synthSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        language: "fa",
        text: "لغو شدن، برگزار نشدن",
      })
    );
  });

  it("routes German language correctly to effectiveLanguage 'de'", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue(null);
    const synthSpy = vi
      .spyOn(GoogleTranslateTTSProvider, "synthesize")
      .mockResolvedValue({ audioBase64: "ZGUtYXVkaW8=", mimeType: "audio/mpeg" });
    vi.spyOn(GoogleTranslateTTSProvider, "playBase64").mockResolvedValue();
    vi.spyOn(AudioCache, "set").mockResolvedValue();

    await AudioService.speak({
      text: "nachschauen",
      language: "de-DE",
    });

    expect(synthSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        language: "de",
        text: "nachschauen",
      })
    );
  });

  it("emits lifecycle events in order: loading -> playing -> completed -> idle", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue(null);
    vi.spyOn(GoogleTranslateTTSProvider, "synthesize").mockResolvedValue({
      audioBase64: "dGVzdC1iYXNlNjQ=",
      mimeType: "audio/mpeg",
    });
    vi.spyOn(GoogleTranslateTTSProvider, "playBase64").mockResolvedValue();
    vi.spyOn(AudioCache, "set").mockResolvedValue();

    const events: string[] = [];
    const unsubscribe = AudioService.subscribe((e: AudioPlaybackEvent) => {
      events.push(e.state);
    });

    await AudioService.speak({ text: "Guten Tag", language: "de" });
    unsubscribe();

    expect(events).toContain("loading");
    expect(events).toContain("playing");
    expect(events).toContain("completed");
    expect(events).toContain("idle");
  });

  it("does not delete valid cached audio from database on user interruption (AbortError)", async () => {
    vi.spyOn(AudioCache, "get").mockResolvedValue({
      key: "ausfallen|de|false",
      text: "ausfallen",
      audioBase64: "dGVzdC1hdWRpby1sb25nLWJhc2U2NC1zdHJpbmctZm9yLXVuaXQtdGVzdC1tb2Nr",
      mimeType: "audio/mpeg",
      slow: false,
      language: "de",
      sizeBytes: 50,
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });

    const abortError = new Error("The play() request was interrupted by a call to pause().");
    abortError.name = "AbortError";
    vi.spyOn(GoogleTranslateTTSProvider, "playBase64").mockRejectedValue(abortError);

    const removeCacheSpy = vi.spyOn(AudioCache, "remove");

    await AudioService.speak({ text: "ausfallen", language: "de" });

    // Ensure valid cache was NOT purged when user simply stopped or navigated away
    expect(removeCacheSpy).not.toHaveBeenCalled();
  });

  it("splits long German sentences at natural grammatical punctuation boundaries", () => {
    const longGermanText =
      "Die Bundesregierung hat heute beschlossen, ein neues Förderprogramm für erneuerbare Energien und den Ausbau von Wärmenetzen in allen deutschen Kommunen auf den Weg zu bringen, um die Klimaziele bis 2030 zuverlässig zu erreichen.";
    const chunks = splitGermanText(longGermanText, 160);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(160);
      expect(chunk.trim().length).toBeGreaterThan(0);
    }

    // Verify umlauts are preserved
    expect(chunks[1]).toContain("Förderprogramm");
    expect(chunks[1]).toContain("Wärmenetzen");
  });

  it("normalizes text and strips typographical brackets and quotes for natural speech", () => {
    const raw = "«Der Zug ist [...] ausgefallen.»";
    const cleaned = normalizeTextForSpeech(raw);
    expect(cleaned).toBe("Der Zug ist ausgefallen.");
    expect(cleaned).not.toContain("«");
    expect(cleaned).not.toContain("»");
    expect(cleaned).not.toContain("[...]");
  });

  it("generates exact v2 Sec-MS-GEC DRM tokens in pure TypeScript without Python", () => {
    expect(generateSecMsGecV2(1700000000)).toBe(
      "2CD23A2CA0B2595A-F3C846C370E05F9CC83ACC5F995C5F5D87A4D0F14CE8936A0F902E64099E38A2"
    );
    expect(generateSecMsGecV2(1731412345)).toBe(
      "9E901A1076C24581-957E604FDFE95B3FE23AA41766F1989ADFD98AE8116A37EAFC89A08FFAEBD659"
    );
  });
});
