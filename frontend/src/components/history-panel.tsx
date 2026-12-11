"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  EyeOff,
  History,
  Loader2,
  RefreshCw,
  ScanEye,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  deleteUserRecord,
  fetchUserRecords,
  type StegoRecord,
} from "@/lib/api";

function formatDate(value: string) {
  const date = new Date(value.includes("T") ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes: number | null) {
  if (bytes === null || bytes === undefined) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HistoryPanel() {
  const [records, setRecords] = useState<StegoRecord[]>([]);
  const [search, setSearch] = useState("");
  const [operation, setOperation] = useState<"all" | "encode" | "decode">("all");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUserRecords({ search, operation });
      setRecords(data.records || []);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load operation history."
      );
    } finally {
      setLoading(false);
    }
  }, [search, operation]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRecords();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadRecords]);

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError(null);
    const previous = records;
    setRecords((prev) => prev.filter((r) => r.id !== id));
    setConfirmId(null);

    try {
      await deleteUserRecord(id);
    } catch (err: unknown) {
      setRecords(previous);
      setError(
        err instanceof Error ? err.message : "Could not delete record."
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="studio-surface rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <History className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              My Operation History
            </h2>
            <p className="text-xs text-muted-foreground">
              Audit trail of your steganography encode and decode runs.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadRecords()}
          disabled={loading}
          className="pressable h-9 gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by cover, secret, or output filename..."
            className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-muted p-1 self-start sm:self-auto">
          {(["all", "encode", "decode"] as const).map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => setOperation(op)}
              className={`pressable rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                operation === op
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {op === "all" ? "All" : op === "encode" ? "Encode" : "Decode"}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {loading && records.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>Loading your history...</span>
        </div>
      ) : records.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/15 py-12 text-center">
          <History className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">
            No matching operations found
          </p>
          <p className="text-xs text-muted-foreground max-w-sm">
            {search || operation !== "all"
              ? "Try clearing your search query or switching the operation filter."
              : "Run an Encode or Decode operation in the Studio to see it recorded here."}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Operation</th>
                  <th className="px-4 py-3 font-medium">Files</th>
                  <th className="px-4 py-3 font-medium">Quality / Mode</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/40">
                {records.map((rec) => (
                  <tr
                    key={rec.id}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        variant={
                          rec.operation === "encode" ? "default" : "secondary"
                        }
                        className="gap-1 capitalize"
                      >
                        {rec.operation === "encode" ? (
                          <EyeOff className="h-3 w-3" />
                        ) : (
                          <ScanEye className="h-3 w-3" />
                        )}
                        {rec.operation}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 max-w-[260px]">
                      <div className="space-y-0.5">
                        {rec.cover_filename && (
                          <p className="truncate font-medium text-foreground">
                            Cover: {rec.cover_filename}
                          </p>
                        )}
                        {rec.secret_filename && (
                          <p className="truncate text-muted-foreground">
                            Secret: {rec.secret_filename}
                          </p>
                        )}
                        {rec.output_filename && (
                          <p className="truncate font-mono text-[11px] text-muted-foreground">
                            Output: {rec.output_filename}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {rec.psnr_db !== null && rec.psnr_db !== undefined && (
                          <span className="rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary">
                            {Number(rec.psnr_db).toFixed(2)} dB
                          </span>
                        )}
                        {rec.lsb_bits !== null &&
                          rec.lsb_bits !== undefined && (
                            <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                              {rec.lsb_bits}-bit LSB
                            </span>
                          )}
                        {rec.decode_mode && (
                          <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                            {rec.decode_mode}
                          </span>
                        )}
                        {formatBytes(rec.payload_bytes) && (
                          <span className="text-[11px] text-muted-foreground">
                            {formatBytes(rec.payload_bytes)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {formatDate(rec.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {confirmId === rec.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            disabled={deletingId === rec.id}
                            onClick={() => void handleDelete(rec.id)}
                          >
                            {deletingId === rec.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              "Confirm"
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setConfirmId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setConfirmId(rec.id)}
                          aria-label={`Delete record ${rec.id}`}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-border bg-background/50 p-4 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    variant={
                      rec.operation === "encode" ? "default" : "secondary"
                    }
                    className="gap-1 capitalize"
                  >
                    {rec.operation === "encode" ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <ScanEye className="h-3 w-3" />
                    )}
                    {rec.operation}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDate(rec.created_at)}
                  </span>
                </div>

                <div className="space-y-0.5">
                  {rec.cover_filename && (
                    <p className="truncate font-medium text-foreground">
                      Cover: {rec.cover_filename}
                    </p>
                  )}
                  {rec.secret_filename && (
                    <p className="truncate text-muted-foreground">
                      Secret: {rec.secret_filename}
                    </p>
                  )}
                  {rec.output_filename && (
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      Output: {rec.output_filename}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                    {rec.psnr_db !== null && rec.psnr_db !== undefined && (
                      <span className="rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary">
                        {Number(rec.psnr_db).toFixed(2)} dB
                      </span>
                    )}
                    {rec.lsb_bits !== null && rec.lsb_bits !== undefined && (
                      <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                        {rec.lsb_bits}-bit
                      </span>
                    )}
                    {rec.decode_mode && (
                      <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                        {rec.decode_mode}
                      </span>
                    )}
                  </div>

                  {confirmId === rec.id ? (
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        disabled={deletingId === rec.id}
                        onClick={() => void handleDelete(rec.id)}
                      >
                        Confirm
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setConfirmId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setConfirmId(rec.id)}
                      aria-label={`Delete record ${rec.id}`}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
