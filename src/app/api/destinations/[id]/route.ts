import {
  FieldValue,
  type DocumentData,
  type UpdateData,
} from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { checkAdminSecret } from "@/lib/admin-auth";
import { buildDestinationUpdate } from "@/lib/destination-update";
import {
  formatAdminCredentialError,
  getFirestore,
} from "@/lib/firebase-admin";
import { serializeDocumentData } from "@/lib/firestore-json";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  if (!checkAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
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

  try {
    const ref = db.collection("destinations").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({
      id: snap.id,
      ...serializeDocumentData(snap.data()!),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Read failed";
    return NextResponse.json(
      { error: formatAdminCredentialError(message) },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!checkAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Body must be an object with fields to update" },
      { status: 400 },
    );
  }

  const built = buildDestinationUpdate(body as Record<string, unknown>);
  if (!built.ok) {
    return NextResponse.json({ error: built.error }, { status: 400 });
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

  try {
    const ref = db.collection("destinations").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const payload: Record<string, unknown> = { ...built.data };
    if (Object.prototype.hasOwnProperty.call(payload, "availableTransportation")) {
      payload.transportTags = FieldValue.delete();
      payload["往路"] = FieldValue.delete();
      payload["復路"] = FieldValue.delete();
    }
    await ref.update(payload as UpdateData<DocumentData>);
    const next = await ref.get();
    return NextResponse.json({
      id: next.id,
      ...serializeDocumentData(next.data()!),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Update failed";
    return NextResponse.json(
      { error: formatAdminCredentialError(message) },
      { status: 500 },
    );
  }
}
