import React, { useState, useRef, useEffect } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { BrowserSpeechProvider } from "../../services/tts/BrowserSpeechProvider";

export interface DiagnosticResult {
  timestamp: string;
  userAgent: string;
  isPWA: boolean;
  isSecureContext: boolean;
  isOnline: boolean;
  screenOrientation?: string;

  // Web Audio Context
  webAudioSupported: boolean;
  audioContextStateBefore: string;
  audioContextStateAfterResume: string;
  sampleRate?: number;
  maxChannelCount?: number;

  // Codec support
  codecs: {
    mp3: string;
    mpeg: string;
    wav: string;
    oggOpus: string;
    webmOpus: string;
    aac: string;
  };

  // Hardware sound beep test
  hardwareBeepResult: string;

  // Backend /api/tts check
  networkDurationMs?: number;
  httpStatus?: number;
  apiSuccess?: boolean;
  voiceUsed?: string;
  mimeTypeReceived?: string;
  base64Length?: number;
  base64Header?: string;
  firstBytesHex?: string;
  detectedFormat?: string;
  apiErrorMessage?: string;

  // Web Audio Decode & Playback
  webAudioDecodeSuccess?: boolean;
  webAudioDuration?: number;
  webAudioChannels?: number;
  webAudioSampleRate?: number;
  webAudioDecodeError?: string;
  webAudioPlayResult?: string;

  // HTMLAudio Blob URL Playback
  blobUrlCreated?: boolean;
  blobPlayPromiseSuccess?: boolean;
  blobPlayEventTriggered?: boolean;
  blobPlayError?: string;
  blobErrorCode?: number;

  // HTMLAudio Data URL Playback
  dataUrlPlayPromiseSuccess?: boolean;
  dataUrlPlayError?: string;

  // Direct Google TTS Fallback test
  googleDirectUrlTest?: string;

  // Device Native SpeechSynthesis
  deviceSpeechSynthesisSupported?: boolean;
  deviceVoicesCount?: number;
  devicePersianVoicesCount?: number;
  devicePersianVoiceNames?: string[];
  deviceSpeechSynthesisTestResult?: string;
}

export interface PersianAudioDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PersianAudioDiagnosticModal: React.FC<
  PersianAudioDiagnosticModalProps
> = ({ isOpen, onClose }) => {
  const { direction, isRTL, t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [activeStep, setActiveStep] = useState<string>("");
  const [report, setReport] = useState<DiagnosticResult | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [playingMethod, setPlayingMethod] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const ui = isRTL
    ? {
        modalTitle: "عیب‌یابی پیشرفته صوت روی موبایل",
        modalSubtitle: "شناسایی دقیق علت عدم پخش صوت در اندروید، کروم و PWA",
        runningBtn: "در حال اجرای آزمایش‌های صوتی...",
        startBtn: "شروع تست جامع عیب‌یابی صوت",
        currentStepPrefix: "مرحله جاری:",
        cardServerTitle: "ارتباط با سرور",
        cardServerError: "خطا در دریافت",
        cardWebAudioTitle: "کدگشایی Web Audio",
        cardWebAudioUnsupported: "پشتیبانی نشد",
        cardBlobTitle: "پخش Blob URL",
        cardMp3Title: "کُدک MP3 مرورگر",
        statusSuccess: "موفق",
        statusFailed: "ناموفق",
        manualSectionTitle:
          "تست شنیداری جداگانه (روی هر دکمه بزنید و ببینید صدا پخش می‌شود یا خیر):",
        manualWebAudio: "۱. پخش با Web Audio API",
        manualBlob: "۲. پخش با Blob URL",
        manualDataUrl: "۳. پخش با Data URL",
        manualGoogle: "۴. تست مستقیم گوگل ترنسلیت",
        manualDeviceSpeech:
          "۵. تست خواندن با موتور صوتی گوشی (Device SpeechSynthesis Fallback)",
        liveLogsTitle: "گزارش زنده اجرای آزمایش‌ها:",
        copiedBtn: "گزارش کپی شد! در چت پیست کنید",
        copyBtn: "کپی گزارش کامل عیب‌یابی",
        closeBtn: t.common.close || "بستن",
        runFirstMsg: "لطفاً ابتدا دکمه شروع تست عیب‌یابی را بزنید تا فایل صوتی دریافت شود.",
        manualErrorPrefix: "خطا در پخش دستی",
        copyErrorMsg: "خطا در کپی خودکار، متن را به صورت دستی انتخاب کنید.",
      }
    : {
        modalTitle: "Audio Playback Diagnostics",
        modalSubtitle: "Pinpoint audio playback issues across mobile, desktop, and PWA",
        runningBtn: "Running audio diagnostic tests...",
        startBtn: "Run Full Audio Diagnostics",
        currentStepPrefix: "Current step:",
        cardServerTitle: "Server TTS",
        cardServerError: "Request failed",
        cardWebAudioTitle: "Web Audio Decode",
        cardWebAudioUnsupported: "Not supported",
        cardBlobTitle: "Blob URL Playback",
        cardMp3Title: "Browser MP3 Codec",
        statusSuccess: "Passed",
        statusFailed: "Failed",
        manualSectionTitle:
          "Manual audio playback checks (tap each method to test whether sound plays):",
        manualWebAudio: "1. Play via Web Audio API",
        manualBlob: "2. Play via Blob URL",
        manualDataUrl: "3. Play via Data URL",
        manualGoogle: "4. Direct Google TTS Fallback",
        manualDeviceSpeech: "5. Test Device SpeechSynthesis Fallback",
        liveLogsTitle: "Live diagnostic log:",
        copiedBtn: "Report copied to clipboard!",
        copyBtn: "Copy Full Diagnostic Report",
        closeBtn: t.common.close || "Close",
        runFirstMsg: "Please run the diagnostic test first so sample audio is fetched.",
        manualErrorPrefix: "Manual playback error",
        copyErrorMsg: "Could not copy automatically. Please select and copy the text manually.",
      };

  // Stored audio base64 from test for manual replay
  const testAudioBase64Ref = useRef<string | null>(null);
  const testAudioBytesRef = useRef<Uint8Array | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsRunning(false);
      setActiveStep("");
      setNoticeMessage(null);
    }
  }, [isOpen]);

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, `[${time}] ${msg}`]);
  };

  /**
   * Generates a 0.2-second 440Hz test beep through Web Audio API to verify physical sound hardware.
   */
  const playHardwareBeep = async (): Promise<string> => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return "AudioContext not supported";
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
      return "OK (Beep emitted)";
    } catch (err: any) {
      return `Failed: ${err?.message || err}`;
    }
  };

  const runDiagnostics = async () => {
    setIsRunning(true);
    setLogs([]);
    setCopied(false);
    setNoticeMessage(null);
    testAudioBase64Ref.current = null;
    testAudioBytesRef.current = null;

    addLog(
      isRTL
        ? "شروع تست عیب‌یابی جامع صوت روی این دستگاه..."
        : "Starting full audio diagnostics on this device..."
    );

    const partialReport: DiagnosticResult = {
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      isPWA:
        window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((navigator as any).standalone),
      isSecureContext: window.isSecureContext,
      isOnline: navigator.onLine,
      screenOrientation: window.screen?.orientation?.type || "unknown",
      webAudioSupported: false,
      audioContextStateBefore: "N/A",
      audioContextStateAfterResume: "N/A",
      codecs: {
        mp3: "",
        mpeg: "",
        wav: "",
        oggOpus: "",
        webmOpus: "",
        aac: "",
      },
      hardwareBeepResult: "Pending",
    };

    try {
      // Step 1: Check Audio Context & Codecs
      setActiveStep(
        isRTL
          ? "بررسی سخت‌افزار صوتی و کُدک‌های مرورگر"
          : "Checking audio hardware and browser codecs"
      );
      addLog(`User Agent: ${navigator.userAgent}`);
      addLog(
        `PWA Mode: ${
          partialReport.isPWA
            ? isRTL
              ? "بله (Standalone)"
              : "Yes (Standalone)"
            : isRTL
            ? "خیر (مرورگر)"
            : "No (Browser)"
        }`
      );
      addLog(`Secure Context (HTTPS): ${window.isSecureContext}`);

      const audioEl = document.createElement("audio");
      partialReport.codecs = {
        mp3: audioEl.canPlayType("audio/mp3") || "no",
        mpeg: audioEl.canPlayType("audio/mpeg") || "no",
        wav: audioEl.canPlayType("audio/wav") || "no",
        oggOpus: audioEl.canPlayType('audio/ogg; codecs="opus"') || "no",
        webmOpus: audioEl.canPlayType('audio/webm; codecs="opus"') || "no",
        aac: audioEl.canPlayType("audio/aac") || "no",
      };
      addLog(
        isRTL
          ? `پشتیبانی MP3 (audio/mpeg): ${partialReport.codecs.mpeg}`
          : `MP3 support (audio/mpeg): ${partialReport.codecs.mpeg}`
      );

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      let sharedCtx: AudioContext | null = null;
      if (AudioCtx) {
        partialReport.webAudioSupported = true;
        sharedCtx = new AudioCtx();
        partialReport.audioContextStateBefore = sharedCtx.state;
        partialReport.sampleRate = sharedCtx.sampleRate;
        partialReport.maxChannelCount = sharedCtx.destination.maxChannelCount;
        addLog(
          `Web Audio initial state: ${sharedCtx.state}, SampleRate: ${sharedCtx.sampleRate}Hz`
        );

        try {
          await sharedCtx.resume();
          partialReport.audioContextStateAfterResume = sharedCtx.state;
          addLog(`Web Audio state after resume: ${sharedCtx.state}`);
        } catch (resErr: any) {
          partialReport.audioContextStateAfterResume = `Resume Error: ${resErr?.message || resErr}`;
          addLog(`AudioContext resume error: ${resErr?.message || resErr}`);
        }
      } else {
        addLog(
          isRTL
            ? "هشدار: Web Audio API در این مرورگر وجود ندارد!"
            : "Warning: Web Audio API is not supported in this browser."
        );
      }

      // Step 2: Hardware beep
      setActiveStep(
        isRTL
          ? "تست پخش بوق سخت‌افزاری (Hardware Beep)"
          : "Testing hardware audio beep"
      );
      partialReport.hardwareBeepResult = await playHardwareBeep();
      addLog(
        isRTL
          ? `نتیجه تست بوق: ${partialReport.hardwareBeepResult}`
          : `Hardware beep result: ${partialReport.hardwareBeepResult}`
      );

      // Step 3: Server /api/tts Network Call
      setActiveStep(
        isRTL
          ? "ارسال درخواست تبدیل صوت به سرور (/api/tts)"
          : "Requesting sample TTS audio from server (/api/tts)"
      );
      const testPhrase = isRTL
        ? "سلام، این یک آزمایش صوتی است"
        : "Hello, this is an audio playback test.";
      addLog(
        isRTL
          ? `ارسال متن تست: "${testPhrase}"`
          : `Sending test phrase: "${testPhrase}"`
      );

      const startTime = performance.now();
      let response: Response | null = null;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);

        response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: testPhrase,
            language: isRTL ? "fa" : "en",
            slow: false,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        partialReport.networkDurationMs = Math.round(performance.now() - startTime);
        partialReport.httpStatus = response.status;
        addLog(`Server response: HTTP ${response.status} in ${partialReport.networkDurationMs}ms`);

        if (!response.ok) {
          const errText = await response.text();
          partialReport.apiErrorMessage = `HTTP ${response.status}: ${errText}`;
          addLog(`Server error: ${partialReport.apiErrorMessage}`);
        } else {
          const data = await response.json();
          partialReport.apiSuccess = data.success;
          partialReport.voiceUsed = data.voice || (isRTL ? "نامشخص" : "Unknown");
          partialReport.mimeTypeReceived = data.mimeType || "audio/mpeg";

          if (data.audioContent && typeof data.audioContent === "string") {
            const rawB64 = data.audioContent.replace(/^data:audio\/[a-z0-9]+;base64,/i, "").replace(/\s+/g, "");
            partialReport.base64Length = rawB64.length;
            partialReport.base64Header = rawB64.substring(0, 32);
            testAudioBase64Ref.current = rawB64;
            addLog(`طول داده صوتی base64: ${rawB64.length} کاراکتر (صدا: ${data.voice})`);

            // Binary byte inspection
            const binary = atob(rawB64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            testAudioBytesRef.current = bytes;

            const hexHeader = Array.from(bytes.slice(0, 8))
              .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
              .join(" ");
            partialReport.firstBytesHex = hexHeader;

            // Detect format
            if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
              partialReport.detectedFormat = "MP3 (ID3 tag header detected)";
            } else if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
              partialReport.detectedFormat = "MP3 (MPEG Audio Sync Word detected)";
            } else if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
              partialReport.detectedFormat = "WAV (RIFF header detected)";
            } else {
              partialReport.detectedFormat = `Binary (${hexHeader})`;
            }
            addLog(`فرمت هدر فایل: ${partialReport.detectedFormat} (هگز: ${hexHeader})`);
          } else {
            partialReport.apiErrorMessage = data.error || "audioContent در پاسخ سرور خالی است";
            addLog(`خطا: ${partialReport.apiErrorMessage}`);
          }
        }
      } catch (netErr: any) {
        partialReport.networkDurationMs = Math.round(performance.now() - startTime);
        partialReport.apiErrorMessage = `Network error: ${netErr?.message || netErr}`;
        addLog(`خطای شبکه هنگام ارتباط با سرور: ${netErr?.message || netErr}`);
      }

      // Step 4: Web Audio Decode Test
      if (testAudioBytesRef.current && sharedCtx) {
        setActiveStep(
          isRTL
            ? "تست کدگشایی با Web Audio API (decodeAudioData)"
            : "Testing Web Audio API decoding (decodeAudioData)"
        );
        addLog("Decoding audio buffer via Web Audio API...");
        try {
          const bufferCopy = testAudioBytesRef.current.buffer.slice(0);
          const decoded = await new Promise<AudioBuffer>((res, rej) => {
            const timeout = setTimeout(() => rej(new Error("decode timeout 6000ms")), 6000);
            sharedCtx!.decodeAudioData(
              bufferCopy,
              (buf) => {
                clearTimeout(timeout);
                res(buf);
              },
              (err) => {
                clearTimeout(timeout);
                rej(err || new Error("decodeAudioData callback error"));
              }
            );
          });
          partialReport.webAudioDecodeSuccess = true;
          partialReport.webAudioDuration = Number(decoded.duration.toFixed(2));
          partialReport.webAudioChannels = decoded.numberOfChannels;
          partialReport.webAudioSampleRate = decoded.sampleRate;
          addLog(
            `Web Audio decode succeeded: ${partialReport.webAudioDuration}s, ${decoded.sampleRate}Hz`
          );

          // Attempt real playback test
          try {
            const src = sharedCtx.createBufferSource();
            src.buffer = decoded;
            src.connect(sharedCtx.destination);
            src.start(0);
            partialReport.webAudioPlayResult = isRTL
              ? "پخش آغاز شد (source.start فراخوانی شد)"
              : "Playback started (source.start invoked)";
            addLog("Web Audio API routed audio to output destination.");
          } catch (playErr: any) {
            partialReport.webAudioPlayResult = `Play error: ${playErr?.message || playErr}`;
            addLog(`source.start error: ${playErr?.message || playErr}`);
          }
        } catch (decErr: any) {
          partialReport.webAudioDecodeSuccess = false;
          partialReport.webAudioDecodeError = decErr?.message || String(decErr);
          addLog(`Web Audio decode error: ${partialReport.webAudioDecodeError}`);
        }
      }

      // Step 5: HTMLAudio Blob URL Test
      if (testAudioBytesRef.current) {
        setActiveStep(
          isRTL
            ? "تست پخش با عنصر صوتی و آدرس Blob (HTMLAudioElement)"
            : "Testing HTMLAudioElement Blob URL playback"
        );
        addLog("Creating Blob and URL.createObjectURL...");
        try {
          const blob = new Blob([testAudioBytesRef.current], { type: "audio/mpeg" });
          const blobUrl = URL.createObjectURL(blob);
          partialReport.blobUrlCreated = true;
          addLog(`Blob URL created: ${blobUrl.substring(0, 30)}...`);

          const testAudio = new Audio(blobUrl);
          testAudio.preload = "auto";

          const playPromise = testAudio.play();
          if (playPromise !== undefined) {
            try {
              await playPromise;
              partialReport.blobPlayPromiseSuccess = true;
              addLog("HTMLAudio Blob play() resolved.");
            } catch (pErr: any) {
              partialReport.blobPlayPromiseSuccess = false;
              partialReport.blobPlayError = pErr?.message || String(pErr);
              addLog(`HTMLAudio Blob play() error: ${pErr?.message || pErr}`);
            }
          }
        } catch (bErr: any) {
          partialReport.blobPlayError = `Blob error: ${bErr?.message || bErr}`;
          addLog(`Blob creation/playback error: ${bErr?.message || bErr}`);
        }
      }

      // Step 6: Direct Google Translate TTS Fallback URL Check
      setActiveStep(
        isRTL
          ? "بررسی آدرس مستقیم Google Translate TTS"
          : "Checking direct Google Translate TTS fallback URL"
      );
      try {
        const directUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${
          isRTL ? "fa" : "en"
        }&q=${encodeURIComponent(isRTL ? "سلام" : "Hello")}&client=tw-ob`;
        const directAudio = new Audio(directUrl);
        const canPlay = directAudio.canPlayType("audio/mpeg");
        partialReport.googleDirectUrlTest = `canPlayType(audio/mpeg): ${canPlay || "no"}`;
        addLog(`Direct Google TTS check: ${partialReport.googleDirectUrlTest}`);
      } catch (gErr: any) {
        partialReport.googleDirectUrlTest = `Error: ${gErr?.message || gErr}`;
      }

      // Step 7: Device Native SpeechSynthesis Check (Android Google TTS / Chrome / Safari)
      setActiveStep(
        isRTL
          ? "بررسی موتور سنتز صوتی دستگاه (SpeechSynthesis)"
          : "Checking device native SpeechSynthesis engine"
      );
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        partialReport.deviceSpeechSynthesisSupported = true;
        const allVoices = window.speechSynthesis.getVoices();
        partialReport.deviceVoicesCount = allVoices.length;
        const faVoices = allVoices.filter(
          (v) =>
            v.lang.toLowerCase().startsWith("fa") ||
            v.lang.toLowerCase().includes("persian") ||
            v.name.toLowerCase().includes("persian") ||
            v.name.toLowerCase().includes("farsi")
        );
        partialReport.devicePersianVoicesCount = faVoices.length;
        partialReport.devicePersianVoiceNames = faVoices.map((v) => `${v.name} (${v.lang})`);
        addLog(
          `SpeechSynthesis available (${allVoices.length} total voices, ${faVoices.length} Persian voices)`
        );

        try {
          await BrowserSpeechProvider.speak({
            text: isRTL ? "سلام، تست صوتی دستگاه" : "Hello, device speech synthesis test.",
            language: isRTL ? "fa-IR" : "en-US",
          });
          partialReport.deviceSpeechSynthesisTestResult = isRTL
            ? "موفق (صدای دستگاه پخش شد)"
            : "Passed (device speech played)";
          addLog("Device SpeechSynthesis playback succeeded.");
        } catch (synthErr: any) {
          partialReport.deviceSpeechSynthesisTestResult = `Error: ${synthErr?.message || synthErr}`;
          addLog(`Device SpeechSynthesis error: ${synthErr?.message || synthErr}`);
        }
      } else {
        partialReport.deviceSpeechSynthesisSupported = false;
        partialReport.deviceSpeechSynthesisTestResult = isRTL
          ? "عدم پشتیبانی مرورگر"
          : "Not supported by browser";
        addLog("Browser does not support SpeechSynthesis.");
      }

      addLog(isRTL ? "عیب‌یابی با موفقیت تکمیل شد." : "Diagnostics completed successfully.");
    } catch (err: any) {
      addLog(`Diagnostics error: ${err?.message || err}`);
    } finally {
      setReport(partialReport);
      setIsRunning(false);
      setActiveStep("");
    }
  };

  /**
   * Manual play handler to test individual audio paths on demand.
   */
  const handleManualPlay = async (method: "webaudio" | "blob" | "dataurl" | "directGoogle" | "deviceSpeech") => {
    setPlayingMethod(method);
    setNoticeMessage(null);
    try {
      if (method === "deviceSpeech") {
        await BrowserSpeechProvider.speak({
          text: isRTL
            ? "سلام، این یک آزمایش با موتور صوتی دستگاه شماست"
            : "Hello, this is a test using your device's speech engine.",
          language: isRTL ? "fa-IR" : "en-US",
        });
        return;
      }

      if (method === "directGoogle") {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${
          isRTL ? "fa" : "en"
        }&q=${encodeURIComponent(
          isRTL ? "سلام این یک آزمایش است" : "Hello, this is an audio test."
        )}&client=tw-ob`;
        const a = new Audio(url);
        await a.play();
        return;
      }

      if (!testAudioBytesRef.current && !testAudioBase64Ref.current) {
        setNoticeMessage(ui.runFirstMsg);
        return;
      }

      if (method === "webaudio") {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) throw new Error("Web Audio not supported");
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") await ctx.resume();
        const buf = await ctx.decodeAudioData(testAudioBytesRef.current!.buffer.slice(0));
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } else if (method === "blob") {
        const blob = new Blob([testAudioBytesRef.current!], { type: "audio/mpeg" });
        const url = URL.createObjectURL(blob);
        const a = new Audio(url);
        await a.play();
      } else if (method === "dataurl") {
        const dataUrl = `data:audio/mpeg;base64,${testAudioBase64Ref.current}`;
        const a = new Audio(dataUrl);
        await a.play();
      }
    } catch (err: any) {
      setNoticeMessage(`${ui.manualErrorPrefix} (${method}): ${err?.message || err}`);
    } finally {
      setTimeout(() => setPlayingMethod(null), 1500);
    }
  };

  /**
   * Formats the diagnostic results into a clean markdown block for copying.
   */
  const generateMarkdownReport = (): string => {
    if (!report) return "هیچ داده گزارشی وجود ندارد.";

    return [
      "=== گزارش عیب‌یابی صوت فارسی (Persian Audio Diagnostic Report) ===",
      `تاریخ و زمان: ${report.timestamp}`,
      `دستگاه و مرورگر (User Agent): ${report.userAgent}`,
      `حالت PWA Standalone: ${report.isPWA ? "بله" : "خیر"}`,
      `محیط امن Secure Context: ${report.isSecureContext ? "بله" : "خیر"}`,
      `وضعیت اتصال به اینترنت: ${report.isOnline ? "آنلاین" : "آفلاین"}`,
      `جهت صفحه: ${report.screenOrientation || "N/A"}`,
      "",
      "--- وضعیت سخت‌افزار صوتی و Web Audio ---",
      `پشتیبانی Web Audio API: ${report.webAudioSupported ? "بله" : "خیر"}`,
      `حالت اولیه AudioContext: ${report.audioContextStateBefore}`,
      `حالت پس از Resume: ${report.audioContextStateAfterResume}`,
      `نرخ نمونه‌برداری (SampleRate): ${report.sampleRate || "N/A"} Hz`,
      `تعداد کانال‌های صوتی: ${report.maxChannelCount || "N/A"}`,
      `نتیجه بوق سخت‌افزاری (Beep): ${report.hardwareBeepResult}`,
      "",
      "--- وضعیت کُدک‌های صوتی مرورگر ---",
      `audio/mpeg (MP3): ${report.codecs.mpeg}`,
      `audio/mp3: ${report.codecs.mp3}`,
      `audio/wav: ${report.codecs.wav}`,
      `audio/ogg opus: ${report.codecs.oggOpus}`,
      `audio/webm opus: ${report.codecs.webmOpus}`,
      `audio/aac: ${report.codecs.aac}`,
      "",
      "--- خروجی فراخوانی سرور (/api/tts) ---",
      `کد وضعیت HTTP: ${report.httpStatus || "N/A"}`,
      `مدت زمان شبکه: ${report.networkDurationMs || "N/A"} ms`,
      `پاسخ موفقیت‌آمیز سرور: ${report.apiSuccess ? "بله" : "خیر"}`,
      `صدای استفاده‌شده: ${report.voiceUsed || "N/A"}`,
      `نوع محتوا (MIME): ${report.mimeTypeReceived || "N/A"}`,
      `طول داده صوتی (Base64 length): ${report.base64Length || 0} bytes`,
      `هدر هگز فایل صوتی: ${report.firstBytesHex || "N/A"}`,
      `فرمت شناسایی‌شده: ${report.detectedFormat || "N/A"}`,
      report.apiErrorMessage ? `پیام خطای API: ${report.apiErrorMessage}` : null,
      "",
      "--- تست‌های پخش در مرورگر ---",
      `کدگشایی Web Audio: ${report.webAudioDecodeSuccess ? "موفق" : "ناموفق"}`,
      report.webAudioDuration ? `طول فایل صوت: ${report.webAudioDuration} ثانیه` : null,
      report.webAudioDecodeError ? `خطای کدگشایی Web Audio: ${report.webAudioDecodeError}` : null,
      `نتیجه پخش Web Audio: ${report.webAudioPlayResult || "انجام نشد"}`,
      `ایجاد Blob URL: ${report.blobUrlCreated ? "موفق" : "ناموفق"}`,
      `پخش با HTMLAudio (Blob): ${report.blobPlayPromiseSuccess ? "موفق" : "ناموفق"}`,
      report.blobPlayError ? `خطای پخش Blob: ${report.blobPlayError}` : null,
      `تست مستقیم آدرس Google TTS: ${report.googleDirectUrlTest || "N/A"}`,
      "",
      "--- وضعیت موتور سنتز صوتی بومی دستگاه (Device SpeechSynthesis) ---",
      `پشتیبانی از SpeechSynthesis: ${report.deviceSpeechSynthesisSupported ? "بله" : "خیر"}`,
      `تعداد کل صداهای نصب‌شده روی دستگاه: ${report.deviceVoicesCount ?? "N/A"}`,
      `تعداد صداهای اختصاصی فارسی: ${report.devicePersianVoicesCount ?? 0}`,
      `نام صداهای فارسی شناسایی‌شده: ${report.devicePersianVoiceNames && report.devicePersianVoiceNames.length > 0 ? report.devicePersianVoiceNames.join(", ") : "صداهای فارسی مستقل یافت نشد (موتور اندروید Google TTS به صورت خودکار فارسی را تلفظ می‌کند)"}`,
      `نتیجه تست خواندن دستگاه: ${report.deviceSpeechSynthesisTestResult || "N/A"}`,
      "",
      "--- لاگ‌های فنی جزئی ---",
      ...logs,
      "==================================================================",
    ]
      .filter((line) => line !== null)
      .join("\n");
  };

  const handleCopyReport = async () => {
    const text = generateMarkdownReport();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3500);
    } catch {
      setNoticeMessage(ui.copyErrorMsg);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 antialiased overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg bg-surface-container-lowest text-on-surface rounded-2xl p-4 sm:p-5 border border-indigo-100/60 dark:border-outline-variant/30 shadow-2xl space-y-4 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        dir={direction}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-indigo-100/40 dark:border-outline-variant/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[20px]">
                hearing
              </span>
            </div>
            <div>
              <h2
                className={`text-[14px] font-bold text-on-surface ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {ui.modalTitle}
              </h2>
              <p className="text-[11px] text-secondary">
                {ui.modalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ui.closeBtn}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container-low transition cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Action Button & Progress */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={isRunning}
            className={`w-full h-11 rounded-xl font-bold text-[13px] flex items-center justify-center gap-2 transition active:scale-95 shadow-xs cursor-pointer ${
              isRunning
                ? "bg-primary/50 text-white cursor-wait"
                : "bg-primary-container text-on-primary hover:bg-primary"
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                isRunning ? "animate-spin" : ""
              }`}
            >
              {isRunning ? "progress_activity" : "play_circle"}
            </span>
            <span>
              {isRunning ? ui.runningBtn : ui.startBtn}
            </span>
          </button>

          {isRunning && activeStep && (
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 flex items-center gap-2 text-[11.5px] text-primary font-medium animate-pulse">
              <span className="material-symbols-outlined text-[16px] animate-spin">
                sync
              </span>
              <span>
                {ui.currentStepPrefix} {activeStep}
              </span>
            </div>
          )}

          {noticeMessage && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11.5px] font-medium">
              {noticeMessage}
            </div>
          )}
        </div>

        {/* Results Overview */}
        {report && (
          <div className="flex-1 overflow-y-auto space-y-3 pr-1 -mr-1">
            {/* Quick Status Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* Card 1: Server TTS */}
              <div
                className={`p-2.5 rounded-xl border flex flex-col items-center text-center gap-1 ${
                  report.apiSuccess
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {report.apiSuccess ? "cloud_done" : "cloud_off"}
                </span>
                <span className="text-[11px] font-bold">{ui.cardServerTitle}</span>
                <span className="text-[9.5px]">
                  {report.apiSuccess
                    ? `${report.networkDurationMs}ms (HTTP ${report.httpStatus})`
                    : report.apiErrorMessage || ui.cardServerError}
                </span>
              </div>

              {/* Card 2: Web Audio Decoding */}
              <div
                className={`p-2.5 rounded-xl border flex flex-col items-center text-center gap-1 ${
                  report.webAudioDecodeSuccess
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {report.webAudioDecodeSuccess ? "graphic_eq" : "warning"}
                </span>
                <span className="text-[11px] font-bold">{ui.cardWebAudioTitle}</span>
                <span className="text-[9.5px]">
                  {report.webAudioDecodeSuccess
                    ? `${report.webAudioDuration}s (${report.webAudioSampleRate}Hz)`
                    : report.webAudioDecodeError || ui.cardWebAudioUnsupported}
                </span>
              </div>

              {/* Card 3: Blob URL Play */}
              <div
                className={`p-2.5 rounded-xl border flex flex-col items-center text-center gap-1 ${
                  report.blobPlayPromiseSuccess
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {report.blobPlayPromiseSuccess ? "play_arrow" : "pause_circle"}
                </span>
                <span className="text-[11px] font-bold">{ui.cardBlobTitle}</span>
                <span className="text-[9.5px]">
                  {report.blobPlayPromiseSuccess ? ui.statusSuccess : ui.statusFailed}
                </span>
              </div>

              {/* Card 4: Codec Support */}
              <div
                className={`p-2.5 rounded-xl border flex flex-col items-center text-center gap-1 ${
                  report.codecs.mpeg !== "no"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  audiotrack
                </span>
                <span className="text-[11px] font-bold">{ui.cardMp3Title}</span>
                <span className="text-[9.5px]">{report.codecs.mpeg || "no"}</span>
              </div>
            </div>

            {/* Manual Playback Tests */}
            <div className="p-3 rounded-xl bg-surface-container-low border border-indigo-100/60 dark:border-outline-variant/30 space-y-2">
              <p className="text-[11.5px] font-bold text-on-surface flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-primary">
                  touch_app
                </span>
                <span>{ui.manualSectionTitle}</span>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleManualPlay("webaudio")}
                  disabled={Boolean(playingMethod)}
                  className="h-8.5 px-3 rounded-lg bg-surface-container-lowest text-[11px] font-semibold border border-indigo-100/60 dark:border-outline-variant/40 flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    volume_up
                  </span>
                  <span>{ui.manualWebAudio}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleManualPlay("blob")}
                  disabled={Boolean(playingMethod)}
                  className="h-8.5 px-3 rounded-lg bg-surface-container-lowest text-[11px] font-semibold border border-indigo-100/60 dark:border-outline-variant/40 flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    link
                  </span>
                  <span>{ui.manualBlob}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleManualPlay("dataurl")}
                  disabled={Boolean(playingMethod)}
                  className="h-8.5 px-3 rounded-lg bg-surface-container-lowest text-[11px] font-semibold border border-indigo-100/60 dark:border-outline-variant/40 flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    data_object
                  </span>
                  <span>{ui.manualDataUrl}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleManualPlay("directGoogle")}
                  disabled={Boolean(playingMethod)}
                  className="h-8.5 px-3 rounded-lg bg-surface-container-lowest text-[11px] font-semibold border border-indigo-100/60 dark:border-outline-variant/40 flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-emerald-500">
                    public
                  </span>
                  <span>{ui.manualGoogle}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleManualPlay("deviceSpeech")}
                  disabled={Boolean(playingMethod)}
                  className="h-8.5 px-3 rounded-lg bg-surface-container-lowest text-[11px] font-semibold border border-indigo-200 dark:border-primary/40 text-primary flex items-center justify-center gap-1.5 hover:bg-primary/10 transition cursor-pointer sm:col-span-2"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    record_voice_over
                  </span>
                  <span>{ui.manualDeviceSpeech}</span>
                </button>
              </div>
            </div>

            {/* Logs console */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-secondary">
                {ui.liveLogsTitle}
              </span>
              <div className="p-2.5 rounded-xl bg-black/80 text-emerald-400 font-mono text-[10px] leading-relaxed max-h-36 overflow-y-auto ltr text-left select-all">
                {logs.map((log, i) => (
                  <div key={i}>{log}</div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Footer with One-Click Copy */}
        <div className="pt-2 border-t border-indigo-100/40 dark:border-outline-variant/20 flex flex-col sm:flex-row items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={handleCopyReport}
              className={`flex-1 w-full h-10 rounded-xl font-bold text-[12px] flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer shadow-xs ${
                copied
                  ? "bg-emerald-600 text-white"
                  : "bg-secondary-container text-on-secondary-container hover:bg-secondary-container/80"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {copied ? "check_circle" : "content_copy"}
              </span>
              <span>{copied ? ui.copiedBtn : ui.copyBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-28 h-10 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[12px] flex items-center justify-center hover:bg-surface-container-high transition cursor-pointer"
          >
            {ui.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
