import type { SavedSchema } from "../types/network";

const STORAGE_KEY = "wg_architect_saved_schemas";

export function loadSavedSchemas(): SavedSchema[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item) => item?.id && item?.name && typeof item.payload === "string",
    );
  } catch (_error) {
    return [];
  }
}

export function saveSavedSchemas(items: SavedSchema[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function upsertSchema(item: SavedSchema): SavedSchema[] {
  const current = loadSavedSchemas();
  const withoutSameId = current.filter((schema) => schema.id !== item.id);
  const next = [item, ...withoutSameId].slice(0, 100);
  saveSavedSchemas(next);
  return next;
}

export function deleteSchemaById(id: string): SavedSchema[] {
  const next = loadSavedSchemas().filter((item) => item.id !== id);
  saveSavedSchemas(next);
  return next;
}
