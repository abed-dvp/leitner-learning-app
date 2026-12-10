import { flashcardRepo, leitnerRepo, reviewEventRepo } from "../repositories";
import type { Flashcard, LeitnerBoxNumber, LeitnerState } from "../types";
import { getLocalToday } from "../utils/dateUtils";

export const INITIAL_SEEDS: Array<{
  card: Flashcard;
  box: LeitnerBoxNumber;
  daysOffset: number; // 0 = due today, positive = days in future, negative = days past (due)
}> = [
  {
    card: {
      id: "card-entgegenkommen",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "entgegenkommen",
      canonicalForm: "entgegenkommen",
      partOfSpeech: "Verb",
      primaryMeaning: "به استقبال کسی رفتن، مدارا و همکاری کردن",
      synonym: "entgegengehen, eingehen auf",
      exampleFull: "Die Firma kommt den Kunden bei den Preisen entgegen.",
      exampleCloze: "Die Firma kommt den Kunden bei den Preisen [...] .",
      exampleTranslation: "شرکت در زمینه قیمت‌ها با مشتریان مدارا و همکاری می‌کند.",
      grammar: {
        kind: "verb",
        infinitive: "entgegenkommen",
        separable: true,
        auxiliary: "sein",
        participleII: "entgegengekommen",
        usesSeinInPerfect: true,
      },
      similarWords: [
        { word: "zuvorkommen", difference: "پیش‌دستی کردن بر کسی" },
        { word: "ausweichen", difference: "جاخالی دادن یا طفره رفتن" },
      ],
      explanation: "فعل با 'sein' صرف می‌شود و کاربرد استعاری بسیار رایجی در مذاکرات و محیط‌های کاری دارد.",
      secondaryMeaning: "to accommodate, to meet halfway",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 1,
    daysOffset: 0, // Due today!
  },
  {
    card: {
      id: "card-die-herausforderung",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "Herausforderung",
      canonicalForm: "die Herausforderung",
      partOfSpeech: "Substantiv",
      primaryMeaning: "چالش، رقابت دشوار",
      synonym: "die Aufgabe, die Prüfung",
      exampleFull: "Die neue Stelle im Krankenhaus ist eine große Herausforderung für sie.",
      exampleCloze: "Die neue Stelle im Krankenhaus ist eine große [...] für sie.",
      exampleTranslation: "سمت جدید در بیمارستان چالشی بزرگ برای اوست.",
      grammar: {
        kind: "noun",
        article: "die",
        gender: "f",
        plural: "die Herausforderungen",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
      },
      similarWords: [
        { word: "das Problem", difference: "مشکل یا مانع نامطلوب" },
        { word: "die Schwierigkeit", difference: "دشواری در اجرای کار" },
      ],
      explanation: "اسم مؤنث با پسوند سازنده '-ung' که همیشه جنسیت die می‌گیرد و بار معنایی مثبتی دارد.",
      secondaryMeaning: "challenge",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 1,
    daysOffset: 0, // Due today!
  },
  {
    card: {
      id: "card-zuverlaessig",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "zuverlässig",
      canonicalForm: "zuverlässig",
      partOfSpeech: "Adjektiv",
      primaryMeaning: "قابل اعتماد، قابل اطمینان",
      synonym: "verlässlich, vertrauenswürdig",
      exampleFull: "Mein Kollege ist sehr zuverlässig und erledigt alle Aufgaben pünktlich.",
      exampleCloze: "Mein Kollege ist sehr [...] und erledigt alle Aufgaben pünktlich.",
      exampleTranslation: "همکارم بسیار قابل اعتماد است و همه وظایف را سر وقت انجام می‌دهد.",
      grammar: {
        kind: "adjective",
        comparative: "zuverlässiger",
        superlative: "am zuverlässigsten",
      },
      similarWords: [
        { word: "sicher", difference: "امن، قطعی" },
        { word: "ehrlich", difference: "صادق، راستگو" },
      ],
      explanation: "صفتی پرکاربرد برای توصیف ویژگی‌های مثبت کاری در آلمان و رزومه‌های شغلی.",
      secondaryMeaning: "reliable, dependable",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 2,
    daysOffset: 0, // Due today!
  },
  {
    card: {
      id: "card-der-eindruck",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "Eindruck",
      canonicalForm: "der Eindruck",
      partOfSpeech: "Substantiv",
      primaryMeaning: "تصور، احساس اولیه، اثر",
      synonym: "die Wirkung, das Empfinden",
      exampleFull: "Er hat beim Vorstellungsgespräch einen sehr guten Eindruck hinterlassen.",
      exampleCloze: "Er hat beim Vorstellungsgespräch einen sehr guten [...] hinterlassen.",
      exampleTranslation: "او در مصاحبه شغلی تأثیر بسیار خوبی بر جای گذاشت.",
      grammar: {
        kind: "noun",
        article: "der",
        gender: "m",
        plural: "die Eindrücke",
        pluralArticle: "die",
        pluralUsesUmlaut: true,
      },
      similarWords: [
        { word: "der Einfluss", difference: "نفوذ و تأثیرگذاری بلندمدت" },
      ],
      explanation: "ترکیب رایج 'Eindruck machen' یا 'Eindruck hinterlassen'.",
      secondaryMeaning: "impression",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 2,
    daysOffset: 2, // Due in 2 days
  },
  {
    card: {
      id: "card-aufgeben",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "aufgeben",
      canonicalForm: "aufgeben",
      partOfSpeech: "Verb",
      primaryMeaning: "تسلیم شدن، منصرف شدن، پست کردن (نامه)",
      synonym: "kapitulieren, verzichten auf",
      exampleFull: "Gib niemals deine Träume auf, auch wenn es schwer ist.",
      exampleCloze: "Gib niemals deine Träume [...] , auch wenn es schwer ist.",
      exampleTranslation: "هرگز از رویاهایت دست نکش، حتی اگر دشوار باشد.",
      grammar: {
        kind: "verb",
        infinitive: "aufgeben",
        separable: true,
        auxiliary: "haben",
        participleII: "aufgegeben",
        usesSeinInPerfect: false,
      },
      similarWords: [
        { word: "aufhören", difference: "متوقف کردن یک فعالیت" },
      ],
      explanation: "فعل بی‌قاعده و جداشدنی (gibt auf, gab auf, hat aufgegeben).",
      secondaryMeaning: "to give up, to surrender",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 3,
    daysOffset: 0, // Due today!
  },
  {
    card: {
      id: "card-das-ziel",
      learningLanguage: "de",
      explanationLanguage: "fa",
      secondaryTranslationLanguage: "en",
      term: "Ziel",
      canonicalForm: "das Ziel",
      partOfSpeech: "Substantiv",
      primaryMeaning: "هدف، مقصد",
      synonym: "die Absicht, der Zweck",
      exampleFull: "Wir haben unser Ziel am Ende des Jahres erreicht.",
      exampleCloze: "Wir haben unser [...] am Ende des Jahres erreicht.",
      exampleTranslation: "ما در پایان سال به هدف خود رسیدیم.",
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: "die Ziele",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
      },
      similarWords: [
        { word: "der Zweck", difference: "منظور یا فایده یک عمل" },
      ],
      explanation: "اسم خنثی، ترکیب با فعل erreichen به معنی رسیدن به هدف.",
      secondaryMeaning: "goal, target, destination",
      templateId: "default-german-template",
      templateVersion: 1,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
    },
    box: 4,
    daysOffset: 4, // Due in 4 days
  },
];

/**
 * Removes legacy demo cards from the database if they were auto-seeded by previous iterations,
 * ensuring production behavior relies strictly on real user data.
 */
export async function cleanupLegacyDemoSeeds(): Promise<void> {
  // Check if query param specifies explicit seed request (?seed=true or ?devSeed=true)
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    if (params.get("seed") === "true" || params.get("devSeed") === "true") {
      await seedDevelopmentData();
      return;
    }
  }

  const seedCardIds = INITIAL_SEEDS.map((s) => s.card.id);
  for (const cardId of seedCardIds) {
    const existing = await flashcardRepo.getById(cardId);
    if (existing) {
      await flashcardRepo.delete(cardId);
      await leitnerRepo.delete(cardId);
      await reviewEventRepo.deleteByCardId(cardId);
    }
  }
}

/**
 * Explicit development-only seed function.
 * Must NOT be run automatically in production.
 */
export async function seedDevelopmentData(): Promise<void> {
  const today = getLocalToday();

  for (const item of INITIAL_SEEDS) {
    await flashcardRepo.save(item.card);

    let nextReviewDate = today;
    if (item.daysOffset !== 0) {
      const d = new Date();
      d.setDate(d.getDate() + item.daysOffset);
      nextReviewDate = d.toISOString().slice(0, 10);
    }

    const state: LeitnerState = {
      cardId: item.card.id,
      box: item.box,
      nextReviewDate,
      lastReviewedDate: null,
      createdAt: item.card.createdAt,
      updatedAt: item.card.updatedAt,
    };
    await leitnerRepo.save(state);
  }
  console.log(`[DevSeed] Populated ${INITIAL_SEEDS.length} sample cards.`);
}

// Expose on window for manual development/testing invocation
if (typeof window !== "undefined") {
  (window as any).seedDevelopmentData = seedDevelopmentData;
  (window as any).cleanupLegacyDemoSeeds = cleanupLegacyDemoSeeds;
}
