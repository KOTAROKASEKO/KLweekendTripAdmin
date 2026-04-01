"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminFetchHeaders } from "@/lib/admin-auth";
import {
  validateDestinationRow,
  type DestinationRow,
} from "@/lib/destination";
import { getFirebaseClientApp } from "@/lib/firebase-client";
import { useAdminSecret } from "./AdminChrome";

const BATCH_SIZE = 400;

type ParseState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: DestinationRow[] };

type ImportPhase =
  | { kind: "idle" }
  | {
      kind: "running";
      completedBatches: number;
      totalBatches: number;
      importedSoFar: number;
    }
  | {
      kind: "done";
      imported: number;
      batches: number;
    }
  | { kind: "failed"; message: string; importedBeforeFailure: number };

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function DestinationImporter() {
  const { secret } = useAdminSecret();
  const [parseState, setParseState] = useState<ParseState>({ status: "idle" });
  const [importPhase, setImportPhase] = useState<ImportPhase>({ kind: "idle" });

  useEffect(() => {
    getFirebaseClientApp();
  }, []);

  const validations = useMemo(() => {
    if (parseState.status !== "ready") return [];
    return parseState.rows.map((row, index) =>
      validateDestinationRow(row, index),
    );
  }, [parseState]);

  const invalidCount = validations.filter((v) => !v.ok).length;
  const allValid =
    parseState.status === "ready" &&
    parseState.rows.length > 0 &&
    invalidCount === 0;

  const onFile = useCallback((file: File | null) => {
    setImportPhase({ kind: "idle" });
    if (!file) {
      setParseState({ status: "idle" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? "");
        const data = JSON.parse(text) as unknown;
        if (!Array.isArray(data)) {
          setParseState({
            status: "error",
            message: "JSON root must be an array of destination objects.",
          });
          return;
        }
        if (data.length === 0) {
          setParseState({
            status: "error",
            message: "Array is empty.",
          });
          return;
        }
        setParseState({
          status: "ready",
          rows: data as DestinationRow[],
        });
      } catch {
        setParseState({
          status: "error",
          message: "Could not parse JSON. Check file encoding and syntax.",
        });
      }
    };
    reader.onerror = () => {
      setParseState({
        status: "error",
        message: "Failed to read the file.",
      });
    };
    reader.readAsText(file, "UTF-8");
  }, []);

  const runImport = useCallback(async () => {
    if (parseState.status !== "ready" || !allValid) return;

    const rows = parseState.rows;
    const batches = chunk(rows, BATCH_SIZE);
    setImportPhase({
      kind: "running",
      completedBatches: 0,
      totalBatches: batches.length,
      importedSoFar: 0,
    });

    let imported = 0;
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      ...adminFetchHeaders(secret),
    };

    try {
      for (let b = 0; b < batches.length; b++) {
        const res = await fetch("/api/import", {
          method: "POST",
          headers,
          body: JSON.stringify({
            documents: batches[b],
            indexOffset: b * BATCH_SIZE,
          }),
        });
        const payload = (await res.json()) as {
          error?: string;
          written?: number;
          rowErrors?: { index: number; errors: string[] }[];
        };

        if (!res.ok) {
          const base =
            payload.error ??
            `Request failed (${res.status})`;
          const detail =
            payload.rowErrors?.length ?
              ` — ${JSON.stringify(payload.rowErrors.slice(0, 3))}`
            : "";
          setImportPhase({
            kind: "failed",
            message: `${base}${detail}`,
            importedBeforeFailure: imported,
          });
          return;
        }

        imported += payload.written ?? batches[b].length;
        setImportPhase({
          kind: "running",
          completedBatches: b + 1,
          totalBatches: batches.length,
          importedSoFar: imported,
        });
      }

      setImportPhase({
        kind: "done",
        imported,
        batches: batches.length,
      });
    } catch (e) {
      setImportPhase({
        kind: "failed",
        message: e instanceof Error ? e.message : "Network error",
        importedBeforeFailure: imported,
      });
    }
  }, [allValid, parseState, secret]);

  const previewRows =
    parseState.status === "ready" ? parseState.rows.slice(0, 15) : [];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10">
      <header className="space-y-2 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight">
          Destinations import
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Upload a JSON array and bulk-write into the Firestore{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-900">
            destinations
          </code>{" "}
          collection. Required fields per row:{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            name
          </span>
          ,{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            latitude
          </span>
          ,{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            longitude
          </span>
          .
        </p>
      </header>

      <section className="space-y-3">
        <label className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">
          JSON file
        </label>
        <input
          type="file"
          accept=".json,application/json"
          className="block w-full cursor-pointer text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-zinc-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-zinc-800 dark:file:bg-zinc-100 dark:file:text-zinc-900"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
        {parseState.status === "error" && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            {parseState.message}
          </p>
        )}
      </section>

      {parseState.status === "ready" && (
        <>
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-medium">Preview & validation</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {parseState.rows.length} row
                {parseState.rows.length === 1 ? "" : "s"}
                {invalidCount > 0 && (
                  <span className="ml-2 font-medium text-red-600 dark:text-red-400">
                    · {invalidCount} invalid
                  </span>
                )}
              </p>
            </div>

            {invalidCount > 0 && (
              <div className="max-h-48 overflow-auto rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30">
                <ul className="divide-y divide-amber-200 text-sm dark:divide-amber-900/50">
                  {validations
                    .filter((v) => !v.ok)
                    .map((v) => (
                      <li key={v.index} className="px-3 py-2">
                        <span className="font-mono text-xs text-amber-900 dark:text-amber-200">
                          Row {v.index}
                        </span>
                        : {v.errors.join("; ")}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-zinc-50 dark:bg-zinc-900/80">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">name</th>
                    <th className="px-3 py-2 font-medium">lat</th>
                    <th className="px-3 py-2 font-medium">lng</th>
                    <th className="px-3 py-2 font-medium">status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {previewRows.map((row, i) => {
                    const v = validations[i];
                    return (
                      <tr key={i}>
                        <td className="px-3 py-2 font-mono text-xs text-zinc-500">
                          {i}
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2">
                          {cellText(row.name)}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">
                          {cellText(row.latitude)}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">
                          {cellText(row.longitude)}
                        </td>
                        <td className="px-3 py-2">
                          {v?.ok ?
                            <span className="text-emerald-600 dark:text-emerald-400">
                              OK
                            </span>
                          : <span className="text-red-600 dark:text-red-400">
                              Invalid
                            </span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {parseState.rows.length > previewRows.length && (
              <p className="text-xs text-zinc-500">
                Showing first {previewRows.length} of {parseState.rows.length}{" "}
                rows.
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <h2 className="text-lg font-medium">Import</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              If the server uses{" "}
              <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                ADMIN_IMPORT_SECRET
              </code>
              , enter it in the <strong className="font-medium">Admin secret</strong>{" "}
              field in the top bar.
            </p>

            <button
              type="button"
              disabled={!allValid || importPhase.kind === "running"}
              onClick={runImport}
              className="rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {importPhase.kind === "running" ? "Importing…" : "Import to Firestore"}
            </button>

            {importPhase.kind === "running" && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm text-zinc-600 dark:text-zinc-400">
                  <span>
                    Batch {importPhase.completedBatches} /{" "}
                    {importPhase.totalBatches}
                  </span>
                  <span>{importPhase.importedSoFar} written</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                    style={{
                      width: `${
                        importPhase.totalBatches ?
                          (importPhase.completedBatches /
                            importPhase.totalBatches) *
                          100
                        : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {importPhase.kind === "done" && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Finished: {importPhase.imported} document
                {importPhase.imported === 1 ? "" : "s"} written in{" "}
                {importPhase.batches} batch
                {importPhase.batches === 1 ? "" : "es"}.
              </p>
            )}

            {importPhase.kind === "failed" && (
              <div className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                <p className="font-medium">Import stopped</p>
                <p>{importPhase.message}</p>
                {importPhase.importedBeforeFailure > 0 && (
                  <p className="text-xs opacity-90">
                    Documents written before failure:{" "}
                    {importPhase.importedBeforeFailure} (earlier batches are
                    already in Firestore).
                  </p>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
