import {
  AVAILABLE_TRANSPORTATION_VALUES,
  normalizeTagFieldValue,
} from "./destination-update";

export type DestinationRow = Record<string, unknown>;

const ALLOWED_TRANSPORTATION = new Set<string>(AVAILABLE_TRANSPORTATION_VALUES);

export type RowValidation = {
  index: number;
  ok: boolean;
  errors: string[];
};

export function docIdFor(item: DestinationRow): string | null {
  const oid = item.objectID;
  if (oid != null && String(oid).trim() !== "") {
    return String(oid).trim();
  }
  const p = item.path;
  if (typeof p === "string") {
    const seg = p.split("/").filter(Boolean).pop();
    if (seg) return seg;
  }
  return null;
}

export function validateDestinationRow(
  raw: unknown,
  index: number,
): RowValidation {
  const errors: string[] = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { index, ok: false, errors: ["Each item must be a JSON object"] };
  }
  const row = raw as DestinationRow;

  const name = row.name;
  if (name === undefined || name === null) {
    errors.push("name is required");
  } else if (typeof name !== "string" || name.trim() === "") {
    errors.push("name must be a non-empty string");
  }

  const lat = row.latitude;
  if (lat === undefined || lat === null) {
    errors.push("latitude is required");
  } else if (typeof lat !== "number" || !Number.isFinite(lat)) {
    errors.push("latitude must be a finite number");
  }

  const lng = row.longitude;
  if (lng === undefined || lng === null) {
    errors.push("longitude is required");
  } else if (typeof lng !== "number" || !Number.isFinite(lng)) {
    errors.push("longitude must be a finite number");
  }

  if (row.tags !== undefined && !Array.isArray(row.tags)) {
    errors.push("tags must be an array when present");
  }

  const at = row.availableTransportation;
  if (at !== undefined) {
    if (!Array.isArray(at)) {
      errors.push("availableTransportation must be an array when present");
    } else {
      for (const item of at) {
        if (typeof item !== "string" || !ALLOWED_TRANSPORTATION.has(item)) {
          errors.push(
            "availableTransportation entries must be grab, publicTransportation, or car",
          );
          break;
        }
      }
    }
  }

  return { index, ok: errors.length === 0, errors };
}

/** Normalize lastmodified shape used by some exports for Firestore. */
export function normalizeForFirestore(raw: DestinationRow): DestinationRow {
  const d = JSON.parse(JSON.stringify(raw)) as DestinationRow;
  const lm = d.lastmodified;
  if (
    lm &&
    typeof lm === "object" &&
    !Array.isArray(lm) &&
    typeof (lm as { value?: unknown }).value === "number"
  ) {
    d.lastmodified = (lm as { value: number }).value;
  }
  return d;
}

function stripUndefinedShallow(obj: DestinationRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function prepareFirestorePayload(row: DestinationRow): Record<string, unknown> {
  const d = normalizeForFirestore(row);
  if (d.tags !== undefined) {
    d.tags = normalizeTagFieldValue(d.tags) as unknown;
  }
  if (d.tags_en !== undefined) {
    d.tags_en = normalizeTagFieldValue(d.tags_en) as unknown;
  }
  return stripUndefinedShallow(d);
}
