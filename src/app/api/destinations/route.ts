import { FieldPath } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { checkAdminSecret } from "@/lib/admin-auth";
import {
  formatAdminCredentialError,
  getFirestore,
} from "@/lib/firebase-admin";
import { serializeDocumentData } from "@/lib/firestore-json";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 40;
const MAX_LIMIT = 80;

export async function GET(request: Request) {
  if (!checkAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const { searchParams } = new URL(request.url);
  const rawLimit = Number(searchParams.get("limit"));
  const limit = Number.isFinite(rawLimit) ?
      Math.min(MAX_LIMIT, Math.max(1, Math.floor(rawLimit)))
    : DEFAULT_LIMIT;
  const cursor = searchParams.get("cursor")?.trim() || undefined;

  try {
    let q = db
      .collection("destinations")
      .orderBy(FieldPath.documentId())
      .limit(limit + 1);
    if (cursor) {
      q = q.startAfter(cursor);
    }
    const snap = await q.get();
    const docs = snap.docs;
    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;

    const items = page.map((d) => ({
      id: d.id,
      ...serializeDocumentData(d.data()),
    }));

    const nextCursor =
      hasMore && page.length > 0 ? page[page.length - 1].id : null;

    return NextResponse.json({
      items,
      nextCursor,
      count: items.length,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Query failed";
    return NextResponse.json(
      { error: formatAdminCredentialError(message) },
      { status: 500 },
    );
  }
}
