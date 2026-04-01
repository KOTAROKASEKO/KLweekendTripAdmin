"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminFetchHeaders } from "@/lib/admin-auth";
import {
  AVAILABLE_TRANSPORTATION_VALUES,
  parseListInput,
  type AvailableTransportation,
} from "@/lib/destination-update";
import { useAdminSecret } from "./AdminChrome";

type DestinationDoc = { id: string } & Record<string, unknown>;

const PAGE_LIMIT = 40;

function tagsToLines(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .filter((t): t is string => typeof t === "string")
    .join("\n");
}

function numToInput(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}

const TRANSPORT_LABELS: Record<AvailableTransportation, string> = {
  grab: "Grab",
  publicTransportation: "Public transportation",
  car: "Car",
};

function docToAvailableTransportation(
  doc: Record<string, unknown>,
): AvailableTransportation[] {
  const v = doc.availableTransportation;
  if (!Array.isArray(v)) return [];
  const allowed = new Set<string>(AVAILABLE_TRANSPORTATION_VALUES);
  const out: AvailableTransportation[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (typeof item === "string" && allowed.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item as AvailableTransportation);
    }
  }
  return out;
}

function formatTransportCell(value: unknown): string {
  if (!Array.isArray(value)) return "—";
  const allowed = new Set<string>(AVAILABLE_TRANSPORTATION_VALUES);
  const labels = value
    .filter((t): t is AvailableTransportation =>
      typeof t === "string" && allowed.has(t),
    )
    .map((t) => TRANSPORT_LABELS[t]);
  return labels.length > 0 ? labels.join(", ") : "—";
}

type Draft = {
  name: string;
  description: string;
  latitude: string;
  longitude: string;
  tags: string;
  tags_en: string;
  availableTransportation: AvailableTransportation[];
  photoUrl: string;
  googleMapsUri: string;
  source: string;
  path: string;
  objectID: string;
  createdAt: string;
  lastmodified: string;
};

function docToDraft(doc: DestinationDoc): Draft {
  return {
    name: typeof doc.name === "string" ? doc.name : "",
    description: typeof doc.description === "string" ? doc.description : "",
    latitude: numToInput(doc.latitude),
    longitude: numToInput(doc.longitude),
    tags: tagsToLines(doc.tags),
    tags_en: tagsToLines(doc.tags_en),
    availableTransportation: docToAvailableTransportation(doc),
    photoUrl: typeof doc.photoUrl === "string" ? doc.photoUrl : "",
    googleMapsUri:
      typeof doc.googleMapsUri === "string" ? doc.googleMapsUri : "",
    source: typeof doc.source === "string" ? doc.source : "",
    path: typeof doc.path === "string" ? doc.path : "",
    objectID: typeof doc.objectID === "string" ? doc.objectID : "",
    createdAt: numToInput(doc.createdAt),
    lastmodified: numToInput(doc.lastmodified),
  };
}

/** Same logical document → same string (list row vs GET, tag order, etc.). */
function fingerprintFromDoc(doc: Record<string, unknown>): string {
  const d = docToDraft(doc as DestinationDoc);
  const lat = Number(d.latitude);
  const lng = Number(d.longitude);
  const createdAt =
    d.createdAt.trim() === "" ? null : Number(d.createdAt);
  const lastmodified =
    d.lastmodified.trim() === "" ? null : Number(d.lastmodified);
  return JSON.stringify({
    name: d.name,
    description: d.description,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lng) ? lng : null,
    tags: [...parseListInput(d.tags)].sort(),
    tags_en: [...parseListInput(d.tags_en)].sort(),
    availableTransportation: [...d.availableTransportation].sort(),
    photoUrl: d.photoUrl,
    googleMapsUri: d.googleMapsUri,
    source: d.source,
    path: d.path,
    objectID: d.objectID,
    createdAt:
      createdAt !== null && Number.isFinite(createdAt) ? createdAt : null,
    lastmodified:
      lastmodified !== null && Number.isFinite(lastmodified) ?
        lastmodified
      : null,
  });
}

export function DestinationsBrowser() {
  const { secret } = useAdminSecret();
  const [items, setItems] = useState<DestinationDoc[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [editing, setEditing] = useState<DestinationDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const openedDocFingerprintRef = useRef<string | null>(null);

  const headersBase = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...adminFetchHeaders(secret),
    }),
    [secret],
  );

  const fetchPage = useCallback(
    async (cursor: string | undefined, append: boolean) => {
      const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(`/api/destinations?${params}`, {
        headers: adminFetchHeaders(secret),
      });
      const data = (await res.json()) as {
        error?: string;
        items?: DestinationDoc[];
        nextCursor?: string | null;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Failed to load (${res.status})`);
      }
      const next = data.items ?? [];
      setNextCursor(data.nextCursor ?? null);
      if (append) {
        setItems((prev) => [...prev, ...next]);
      } else {
        setItems(next);
      }
    },
    [secret],
  );

  const loadInitial = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      await fetchPage(undefined, false);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Load failed");
      setItems([]);
      setNextCursor(null);
    } finally {
      setListLoading(false);
    }
  }, [fetchPage]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setListError(null);
    try {
      await fetchPage(nextCursor, true);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Load failed");
    } finally {
      setLoadingMore(false);
    }
  };

  const openEdit = (doc: DestinationDoc) => {
    setEditing(doc);
    setDraft(docToDraft(doc));
    setSaveError(null);
    openedDocFingerprintRef.current = fingerprintFromDoc(doc);
  };

  const closeEdit = () => {
    setEditing(null);
    setDraft(null);
    setSaveError(null);
    openedDocFingerprintRef.current = null;
  };

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  const save = async () => {
    if (!editing || !draft) return;
    setSaving(true);
    setSaveError(null);

    const lat = Number(draft.latitude);
    const lng = Number(draft.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setSaveError("Latitude and longitude must be valid numbers.");
      setSaving(false);
      return;
    }

    const createdAt = draft.createdAt.trim() === "" ? NaN : Number(draft.createdAt);
    const lastmodified =
      draft.lastmodified.trim() === "" ? NaN : Number(draft.lastmodified);
    if (draft.createdAt.trim() !== "" && !Number.isFinite(createdAt)) {
      setSaveError("createdAt must be a valid number (epoch ms) or empty.");
      setSaving(false);
      return;
    }
    if (draft.lastmodified.trim() !== "" && !Number.isFinite(lastmodified)) {
      setSaveError("lastmodified must be a valid number (epoch ms) or empty.");
      setSaving(false);
      return;
    }

    const body: Record<string, unknown> = {
      name: draft.name,
      description: draft.description,
      latitude: lat,
      longitude: lng,
      tags: parseListInput(draft.tags),
      tags_en: parseListInput(draft.tags_en),
      availableTransportation: draft.availableTransportation,
      photoUrl: draft.photoUrl,
      googleMapsUri: draft.googleMapsUri,
      source: draft.source,
      path: draft.path,
      objectID: draft.objectID,
    };
    if (draft.createdAt.trim() !== "") {
      body.createdAt = createdAt;
    }
    if (draft.lastmodified.trim() !== "") {
      body.lastmodified = lastmodified;
    }

    try {
      const freshRes = await fetch(
        `/api/destinations/${encodeURIComponent(editing.id)}`,
        { headers: adminFetchHeaders(secret) },
      );
      const freshJson = (await freshRes.json()) as Record<string, unknown>;
      if (!freshRes.ok) {
        setSaveError(
          typeof freshJson.error === "string" ?
            freshJson.error
          : `Could not load latest document (${freshRes.status})`,
        );
        return;
      }
      const freshDoc = {
        ...freshJson,
        id: typeof freshJson.id === "string" ? freshJson.id : editing.id,
      } as DestinationDoc;

      const baseline = openedDocFingerprintRef.current;
      if (
        baseline !== null &&
        fingerprintFromDoc(freshDoc) !== baseline
      ) {
        setSaveError(
          "サーバー上のデータが、この画面を開いたあとに別の内容に更新されています。古いフォームのまま保存すると上書きで失われます。フォームを最新に合わせました — 内容を確認してからもう一度保存してください。",
        );
        openedDocFingerprintRef.current = fingerprintFromDoc(freshDoc);
        setEditing(freshDoc);
        setDraft(docToDraft(freshDoc));
        return;
      }

      const res = await fetch(`/api/destinations/${encodeURIComponent(editing.id)}`, {
        method: "PATCH",
        headers: headersBase,
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setSaveError(
          typeof data.error === "string" ?
            data.error
          : `Save failed (${res.status})`,
        );
        return;
      }
      const updated = {
        ...(data as Record<string, unknown>),
        id: typeof data.id === "string" ? data.id : editing.id,
      } as DestinationDoc;

      setItems((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
      closeEdit();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
      <header className="mb-8 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Destinations</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Browse Firestore documents in{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-900">
            destinations
          </code>
          . Edit{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            tags
          </span>{" "}
          and{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            tags_en
          </span>{" "}
          to improve search and filtering.
        </p>
      </header>

      {listError && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {listError}
        </p>
      )}

      {listLoading ?
        <p className="text-sm text-zinc-500">Loading…</p>
      : <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-900/80">
                <tr>
                  <th className="px-3 py-2 font-medium">Document ID</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">tags</th>
                  <th className="px-3 py-2 font-medium">tags_en</th>
                  <th className="px-3 py-2 font-medium">Transport</th>
                  <th className="px-3 py-2 font-medium w-28" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {items.map((row) => (
                  <tr key={row.id}>
                    <td className="max-w-[140px] align-top break-all px-3 py-2 font-mono text-xs text-zinc-500">
                      {row.id}
                    </td>
                    <td className="max-w-[180px] align-top px-3 py-2 font-medium">
                      {typeof row.name === "string" ? row.name : "—"}
                    </td>
                    <td className="max-w-[220px] align-top px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400">
                      {Array.isArray(row.tags) ?
                        row.tags.filter((t) => typeof t === "string").join(", ")
                      : "—"}
                    </td>
                    <td className="max-w-[220px] align-top px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400">
                      {Array.isArray(row.tags_en) ?
                        row.tags_en.filter((t) => typeof t === "string").join(", ")
                      : "—"}
                    </td>
                    <td className="max-w-[160px] align-top px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400">
                      {formatTransportCell(row.availableTransportation)}
                    </td>
                    <td className="align-top px-3 py-2">
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-900"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {items.length === 0 && (
            <p className="text-sm text-zinc-500">No documents found.</p>
          )}

          {nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-950 dark:hover:bg-zinc-900"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          )}
        </div>
      }

      {editing && draft && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-destination-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-zinc-200 bg-[var(--background)] shadow-xl dark:border-zinc-800">
            <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-zinc-200 bg-[var(--background)] px-5 py-4 dark:border-zinc-800">
              <div>
                <h2
                  id="edit-destination-title"
                  className="text-lg font-semibold"
                >
                  Edit destination
                </h2>
                <p className="mt-1 font-mono text-xs text-zinc-500 break-all">
                  {editing.id}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEdit}
                className="rounded-lg px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              {saveError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                  {saveError}
                </p>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Name
                </span>
                <input
                  value={draft.name}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Description
                </span>
                <textarea
                  value={draft.description}
                  onChange={(e) => updateDraft({ description: e.target.value })}
                  rows={4}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Latitude
                  </span>
                  <input
                    value={draft.latitude}
                    onChange={(e) => updateDraft({ latitude: e.target.value })}
                    inputMode="decimal"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Longitude
                  </span>
                  <input
                    value={draft.longitude}
                    onChange={(e) => updateDraft({ longitude: e.target.value })}
                    inputMode="decimal"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  tags
                </span>
                <span className="block text-xs text-zinc-500">
                  One per line or comma-separated — used for categorization /
                  search.
                </span>
                <textarea
                  value={draft.tags}
                  onChange={(e) => updateDraft({ tags: e.target.value })}
                  rows={5}
                  className="w-full rounded-lg border border-emerald-200 bg-emerald-50/30 px-3 py-2 font-mono text-sm dark:border-emerald-900 dark:bg-emerald-950/20"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                  tags_en
                </span>
                <span className="block text-xs text-zinc-500">
                  English tags — especially important for Algolia / bilingual
                  queries.
                </span>
                <textarea
                  value={draft.tags_en}
                  onChange={(e) => updateDraft({ tags_en: e.target.value })}
                  rows={5}
                  className="w-full rounded-lg border border-sky-200 bg-sky-50/30 px-3 py-2 font-mono text-sm dark:border-sky-900 dark:bg-sky-950/20"
                />
              </label>

              <fieldset className="block space-y-2">
                <legend className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Available transportation
                </legend>
                <p className="text-xs text-zinc-500">
                  Any combination. On save, legacy{" "}
                  <code className="rounded bg-zinc-100 px-1 text-[11px] dark:bg-zinc-900">
                    transportTags
                  </code>
                  ,{" "}
                  <code className="rounded bg-zinc-100 px-1 text-[11px] dark:bg-zinc-900">
                    往路
                  </code>
                  ,{" "}
                  <code className="rounded bg-zinc-100 px-1 text-[11px] dark:bg-zinc-900">
                    復路
                  </code>{" "}
                  are removed from the document.
                </p>
                <div className="flex flex-col gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-950">
                  {AVAILABLE_TRANSPORTATION_VALUES.map((key) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={draft.availableTransportation.includes(key)}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setDraft((d) => {
                            if (!d) return d;
                            const cur = d.availableTransportation;
                            const next =
                              on ?
                                cur.includes(key) ? cur : [...cur, key]
                              : cur.filter((x) => x !== key);
                            return { ...d, availableTransportation: next };
                          });
                        }}
                        className="rounded border-zinc-400"
                      />
                      <span>{TRANSPORT_LABELS[key]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  photoUrl
                </span>
                <input
                  value={draft.photoUrl}
                  onChange={(e) => updateDraft({ photoUrl: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  googleMapsUri
                </span>
                <input
                  value={draft.googleMapsUri}
                  onChange={(e) =>
                    updateDraft({ googleMapsUri: e.target.value })
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    source
                  </span>
                  <input
                    value={draft.source}
                    onChange={(e) => updateDraft({ source: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    path
                  </span>
                  <input
                    value={draft.path}
                    onChange={(e) => updateDraft({ path: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    objectID
                  </span>
                  <input
                    value={draft.objectID}
                    onChange={(e) => updateDraft({ objectID: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    createdAt (ms)
                  </span>
                  <input
                    value={draft.createdAt}
                    onChange={(e) => updateDraft({ createdAt: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    lastmodified (ms)
                  </span>
                  <input
                    value={draft.lastmodified}
                    onChange={(e) =>
                      updateDraft({ lastmodified: e.target.value })
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={closeEdit}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save()}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {saving ? "Saving…" : "Save to Firestore"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
