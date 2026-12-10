import {
  collection,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { firestore } from "../../services/firebase/firebase";
import { DEFAULT_TEMPLATE } from "../index";
import type { CardTemplate } from "../../types";
import type { ITemplateRepository } from "../index";

export class FirestoreTemplateRepository implements ITemplateRepository {
  constructor(private readonly uid: string) {}

  private docRef(id: string) {
    return doc(firestore, "users", this.uid, "templates", id);
  }

  async getDefault(): Promise<CardTemplate> {
    const snap = await getDoc(this.docRef(DEFAULT_TEMPLATE.id));
    if (!snap.exists()) {
      await this.save(DEFAULT_TEMPLATE);
      return DEFAULT_TEMPLATE;
    }

    const found = snap.data() as CardTemplate;

    // Auto-migrate missing sections if template was created in an older schema
    const existingKeys = new Set(found.backSections.map((s) => s.key));
    let hasChanges = false;
    const mergedSections = [...found.backSections].sort((a, b) => a.order - b.order);

    DEFAULT_TEMPLATE.backSections.forEach((defSec) => {
      if (!existingKeys.has(defSec.key)) {
        if (defSec.key === "transformedExample") {
          const afterIdx = mergedSections.findIndex(
            (s) => s.key === "exampleTranslation"
          );
          const fallbackIdx =
            afterIdx !== -1
              ? afterIdx
              : mergedSections.findIndex((s) => s.key === "example");
          if (fallbackIdx !== -1) {
            mergedSections.splice(fallbackIdx + 1, 0, { ...defSec });
          } else {
            mergedSections.push({ ...defSec });
          }
        } else {
          mergedSections.push({ ...defSec });
        }
        hasChanges = true;
      }
    });

    if (hasChanges) {
      mergedSections.forEach((sec, idx) => {
        sec.order = idx + 1;
      });
    }

    const frontConfig = {
      ...DEFAULT_TEMPLATE.frontConfig,
      ...(found.frontConfig || {}),
    };

    if (hasChanges || !found.frontConfig) {
      const updated: CardTemplate = {
        ...found,
        frontConfig,
        backSections: mergedSections,
      };
      await this.save(updated);
      return updated;
    }

    return found;
  }

  async getById(id: string): Promise<CardTemplate | undefined> {
    const snap = await getDoc(this.docRef(id));
    if (!snap.exists()) {
      if (id === DEFAULT_TEMPLATE.id) {
        await this.save(DEFAULT_TEMPLATE);
        return DEFAULT_TEMPLATE;
      }
      return undefined;
    }
    return snap.data() as CardTemplate;
  }

  async save(template: CardTemplate): Promise<void> {
    const updatedAt = template.updatedAt || new Date().toISOString();
    await setDoc(
      this.docRef(template.id),
      {
        ...template,
        updatedAt,
        _serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
}
