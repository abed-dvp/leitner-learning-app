import type { Flashcard, FlashcardOutput } from "../types";
import { flashcardRepo } from "../repositories";
import { FlashcardService } from "./FlashcardService";

// Feature flag to temporarily disable AI image generation on the frontend.
// Keep existing implementation intact for possible future reactivation.
export const AI_IMAGE_GENERATION_ENABLED = false;
export const AI_IMAGE_GENERATION_DISABLED_MESSAGE =
  "AI image generation is temporarily disabled.";

export interface MemoryImageResult {
  success: boolean;
  imageUrl?: string;
  updatedCard?: Flashcard;
  error?: string;
}

export class MemoryImageService {
  /**
   * Explicitly triggers memory image generation for a vocabulary card.
   * Only called upon explicit user click. Never invoked automatically.
   */
  static async generateImageForCard(
    card: Flashcard | FlashcardOutput
  ): Promise<MemoryImageResult> {
    if (!AI_IMAGE_GENERATION_ENABLED) {
      return {
        success: false,
        error: AI_IMAGE_GENERATION_DISABLED_MESSAGE,
      };
    }

    try {
      // Determine noun gender and article from existing card data
      const article =
        card.grammar?.kind === "noun" ? card.grammar.article || null : null;
      const gender =
        card.grammar?.kind === "noun" ? card.grammar.gender || null : null;

      const response = await fetch("/api/gemini/generate-memory-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          cardId: "id" in card ? card.id : undefined,
          term: card.term,
          canonicalForm: card.canonicalForm || card.term,
          partOfSpeech: card.partOfSpeech,
          gender,
          article,
          primaryMeaning: card.primaryMeaning,
          exampleFull: card.exampleFull,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        const isFa = typeof document !== "undefined" && document.documentElement.lang === "fa";
        throw new Error(
          data.error ||
            (isFa ? "خطا در تولید تصویر یادسپار" : "Failed to generate memory image.")
        );
      }

      const imageUrl = data.imageUrl as string;

      // If this is a persisted Flashcard (has an id), save the updated card
      if ("id" in card && card.id) {
        const updatedCard: Flashcard = {
          ...card,
          memoryImageUrl: imageUrl,
          updatedAt: new Date().toISOString(),
        };

        // Persist to Dexie and Firestore
        await flashcardRepo.save(updatedCard);

        // Also notify via FlashcardService event
        try {
          await FlashcardService.updateFlashcardContent(updatedCard);
        } catch {
          // FlashcardService will dispatch or sync
        }

        // Dispatch general event for UI components to reload if needed
        window.dispatchEvent(
          new CustomEvent("leitner-card-updated", {
            detail: { cardId: updatedCard.id, card: updatedCard },
          })
        );

        return {
          success: true,
          imageUrl,
          updatedCard,
        };
      }

      return {
        success: true,
        imageUrl,
      };
    } catch (err: any) {
      console.error("[MemoryImageService] Error generating image:", err);
      const isFa = typeof document !== "undefined" && document.documentElement.lang === "fa";
      return {
        success: false,
        error:
          err?.message ||
          (isFa
            ? "خطا در برقراری ارتباط با مدل تصویرساز"
            : "Error communicating with the image generation service."),
      };
    }
  }
}
