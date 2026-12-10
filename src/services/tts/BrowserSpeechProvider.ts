export interface BrowserSpeechOptions {
  text: string;
  language?: string;
  voiceName?: string;
  speed?: number;
}

export class BrowserSpeechProvider {
  private static activeUtterance: SpeechSynthesisUtterance | null = null;
  private static activeTimer: ReturnType<typeof setTimeout> | null = null;
  private static activeResolve: (() => void) | null = null;

  /**
   * Returns available German voices in the browser.
   */
  static getGermanVoices(): Promise<SpeechSynthesisVoice[]> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve([]);
        return;
      }

      const getVoices = () => {
        const voices = window.speechSynthesis.getVoices();
        const deVoices = voices.filter(
          (v) => v.lang.startsWith("de") || v.lang.includes("DE")
        );
        return deVoices.length > 0 ? deVoices : voices;
      };

      const existing = getVoices();
      if (existing.length > 0) {
        resolve(existing);
        return;
      }

      window.speechSynthesis.onvoiceschanged = () => {
        resolve(getVoices());
      };

      setTimeout(() => {
        resolve(getVoices());
      }, 500);
    });
  }

  /**
   * Speaks text using browser SpeechSynthesis as a fallback.
   * Resolves when playback finishes, fails, or times out.
   */
  static speak(options: BrowserSpeechOptions): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }

      this.stop();

      const textToSpeak = (options.text || "").trim();
      if (!textToSpeak) {
        resolve();
        return;
      }

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (this.activeTimer) {
          clearTimeout(this.activeTimer);
          this.activeTimer = null;
        }
        this.activeUtterance = null;
        this.activeResolve = null;
        resolve();
      };

      this.activeResolve = done;

      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      this.activeUtterance = utterance;

      utterance.rate = options.speed || 1.0;
      utterance.lang = options.language || "de-DE";

      // Select voice if available
      const voices = window.speechSynthesis.getVoices();
      if (options.voiceName) {
        const matching = voices.find((v) => v.name === options.voiceName);
        if (matching) {
          utterance.voice = matching;
        }
      } else {
        const targetLang = (options.language || "de-DE").toLowerCase();
        const langPrefix = targetLang.split("-")[0];
        const matchedVoice = voices.find(
          (v) =>
            v.lang.toLowerCase() === targetLang ||
            v.lang.toLowerCase().replace("_", "-") === targetLang ||
            v.lang.toLowerCase().startsWith(langPrefix)
        );
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
      }

      // Safety timer for mobile browsers where speechSynthesis sometimes drops onend
      const maxDurationMs = Math.min(25000, Math.max(5000, textToSpeak.length * 180));
      this.activeTimer = setTimeout(() => {
        done();
      }, maxDurationMs);

      utterance.onend = () => {
        done();
      };

      utterance.onerror = (e) => {
        console.warn("BrowserSpeechProvider error:", e);
        done();
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn("BrowserSpeechProvider speak exception:", err);
        done();
      }
    });
  }

  static stop(): void {
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.activeResolve) {
      const resolvePrev = this.activeResolve;
      this.activeResolve = null;
      resolvePrev();
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
      this.activeUtterance = null;
    }
  }

  static isSpeaking(): boolean {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      return window.speechSynthesis.speaking;
    }
    return false;
  }
}
