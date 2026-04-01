/** Stored in Firestore; UI labels are Grab / Public transportation / Car. */
export const AVAILABLE_TRANSPORTATION_VALUES = [
  "grab",
  "publicTransportation",
  "car",
] as const;

export type AvailableTransportation =
  (typeof AVAILABLE_TRANSPORTATION_VALUES)[number];

const ALLOWED_TRANSPORTATION = new Set<string>(
  AVAILABLE_TRANSPORTATION_VALUES,
);

function asAvailableTransportationArray(
  value: unknown,
): AvailableTransportation[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const out: AvailableTransportation[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") return null;
    if (!ALLOWED_TRANSPORTATION.has(item)) return null;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item as AvailableTransportation);
  }
  return out;
}

/** Fields clients may PATCH on a destination document. */
export const PATCHABLE_DESTINATION_KEYS = [
  "name",
  "description",
  "latitude",
  "longitude",
  "tags",
  "tags_en",
  "photoUrl",
  "googleMapsUri",
  "availableTransportation",
  "source",
  "path",
  "objectID",
  "createdAt",
  "lastmodified",
] as const;

export type PatchableDestinationKey = (typeof PATCHABLE_DESTINATION_KEYS)[number];

export type DestinationPatchResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string };

function asStringArray(value: unknown): string[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    return null;
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const t = item.trim();
    if (t) out.push(t);
  }
  return out;
}

/** Trim, lowercase, dedupe for tags / tags_en (Algolia facets & filters stay consistent). */
export function normalizeTagStringListForStorage(arr: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    const t = item.trim().toLowerCase();
    if (!t) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

export function normalizeTagFieldValue(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const strings = value.filter((x): x is string => typeof x === "string");
  return normalizeTagStringListForStorage(strings);
}

/** Parse textarea / CSV lines into trimmed non-empty strings. */
export function parseListInput(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Build a Firestore update object from a partial body. Only whitelisted keys;
 * omits keys not present in `raw`.
 */
export function buildDestinationUpdate(
  raw: Record<string, unknown>,
): DestinationPatchResult {
  const out: Record<string, unknown> = {};

  for (const key of PATCHABLE_DESTINATION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];

    switch (key) {
      case "name": {
        if (typeof value !== "string" || value.trim() === "") {
          return { ok: false, error: "name must be a non-empty string" };
        }
        out.name = value.trim();
        break;
      }
      case "description": {
        if (value !== null && typeof value !== "string") {
          return { ok: false, error: "description must be a string" };
        }
        out.description = value === null ? "" : String(value);
        break;
      }
      case "latitude":
      case "longitude": {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          return {
            ok: false,
            error: `${key} must be a finite number`,
          };
        }
        out[key] = value;
        break;
      }
      case "tags":
      case "tags_en": {
        const arr = asStringArray(value);
        if (arr === null) {
          return { ok: false, error: `${key} must be an array of strings` };
        }
        out[key] = normalizeTagStringListForStorage(arr);
        break;
      }
      case "availableTransportation": {
        const arr = asAvailableTransportationArray(value);
        if (arr === null) {
          return {
            ok: false,
            error: `availableTransportation must be an array of: ${AVAILABLE_TRANSPORTATION_VALUES.join(", ")}`,
          };
        }
        out.availableTransportation = arr;
        break;
      }
      case "photoUrl":
      case "googleMapsUri":
      case "source":
      case "path":
      case "objectID": {
        if (value !== null && typeof value !== "string") {
          return { ok: false, error: `${key} must be a string` };
        }
        out[key] = value === null ? "" : String(value);
        break;
      }
      case "createdAt":
      case "lastmodified": {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          return {
            ok: false,
            error: `${key} must be a finite number (epoch ms)`,
          };
        }
        out[key] = value;
        break;
      }
      default:
        break;
    }
  }

  if (Object.keys(out).length === 0) {
    return { ok: false, error: "No valid fields to update" };
  }

  return { ok: true, data: out };
}
