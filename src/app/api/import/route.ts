import { NextResponse } from "next/server";
import {
  docIdFor,
  prepareFirestorePayload,
  validateDestinationRow,
  type DestinationRow,
} from "@/lib/destination";
import { checkAdminSecret } from "@/lib/admin-auth";
import {
  formatAdminCredentialError,
  getFirestore,
} from "@/lib/firebase-admin";

export const runtime = "nodejs";

const MAX_BATCH = 400;

export async function POST(request: Request) {
  if (!checkAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !Array.isArray((body as { documents?: unknown }).documents)
  ) {
    return NextResponse.json(
      { error: "Body must be { documents: object[], indexOffset?: number }" },
      { status: 400 },
    );
  }

  const { documents, indexOffset: rawOffset } = body as {
    documents: unknown[];
    indexOffset?: unknown;
  };
  const indexOffset =
    typeof rawOffset === "number" && Number.isFinite(rawOffset) && rawOffset >= 0 ?
      Math.floor(rawOffset)
    : 0;

  if (documents.length === 0) {
    return NextResponse.json({ error: "documents array is empty" }, { status: 400 });
  }

  if (documents.length > MAX_BATCH) {
    return NextResponse.json(
      { error: `At most ${MAX_BATCH} documents per request` },
      { status: 400 },
    );
  }

  const rowErrors: { index: number; errors: string[] }[] = [];
  for (let i = 0; i < documents.length; i++) {
    const v = validateDestinationRow(documents[i], indexOffset + i);
    if (!v.ok) {
      rowErrors.push({ index: v.index, errors: v.errors });
    }
  }
  if (rowErrors.length > 0) {
    return NextResponse.json(
      { error: "Validation failed", rowErrors },
      { status: 400 },
    );
  }

  let db: ReturnType<typeof getFirestore>;
  try {
    db = getFirestore();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: formatAdminCredentialError(message) },
      { status: 500 },
    );
  }

  const batch = db.batch();
  const documentIds: string[] = [];

  for (const raw of documents) {
    const row = raw as DestinationRow;
    const payload = prepareFirestorePayload(row);
    const explicitId = docIdFor(row);
    const ref = explicitId
      ? db.collection("destinations").doc(explicitId)
      : db.collection("destinations").doc();
    documentIds.push(ref.id);
    batch.set(ref, payload);
  }

  try {
    await batch.commit();
  } catch (e) {
    const message = e instanceof Error ? e.message : "Batch commit failed";
    return NextResponse.json(
      { error: formatAdminCredentialError(message) },
      { status: 500 },
    );
  }

  return NextResponse.json({
    written: documents.length,
    documentIds,
  });
}
