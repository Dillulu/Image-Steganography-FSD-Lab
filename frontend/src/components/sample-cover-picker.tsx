/* eslint-disable @next/next/no-img-element */
"use client";

import { useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Globe,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  fetchSampleCoverFile,
  fetchSampleCovers,
  type SampleCoverItem,
} from "@/lib/api";

interface SampleCoverPickerProps {
  onSelectCover: (file: File) => void;
  disabled?: boolean;
}

export function SampleCoverPicker({
  onSelectCover,
  disabled = false,
}: SampleCoverPickerProps) {
  const [open, setOpen] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [items, setItems] = useState<SampleCoverItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadCovers = async () => {
    setLoadingList(true);
    setError(null);
    try {
      const data = await fetchSampleCovers();
      setItems(data.items || []);
      setSource(data.source || "Picsum Photos REST API");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load sample covers from API."
      );
    } finally {
      setLoadingList(false);
    }
  };

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next && items.length === 0 && !loadingList) {
      void loadCovers();
    }
  };

  const handlePick = async (item: SampleCoverItem) => {
    if (selectingId || disabled) return;
    setSelectingId(item.id);
    setError(null);
    try {
      const file = await fetchSampleCoverFile(item.id);
      onSelectCover(file);
      setOpen(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to fetch sample cover."
      );
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={handleToggle}
          className="pressable h-8 gap-1.5 text-xs font-medium"
        >
          <Globe className="h-3.5 w-3.5 text-primary" />
          <span>Load Sample Cover (Picsum API)</span>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </Button>

        {open && source && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="font-mono">{source}</span>
            <button
              type="button"
              onClick={loadCovers}
              disabled={loadingList || selectingId !== null}
              aria-label="Refresh sample covers"
              className="pressable inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${loadingList ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="rounded-xl border border-border bg-muted/25 p-3.5 space-y-3">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loadingList ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Fetching curated covers from Picsum API...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-6 text-xs text-muted-foreground">
              <ImageIcon className="h-5 w-5" />
              <span>No sample covers available right now.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {items.map((item) => {
                const isSelecting = selectingId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={selectingId !== null || disabled}
                    onClick={() => handlePick(item)}
                    className="pressable group relative overflow-hidden rounded-lg border border-border bg-background text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  >
                    <div className="relative aspect-[3/2] w-full overflow-hidden bg-muted">
                      <img
                        src={item.thumbnailUrl}
                        alt={`Sample cover by ${item.author}`}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      {isSelecting && (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/75 backdrop-blur-[1px]">
                          <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]">
                      <span className="truncate font-medium text-foreground">
                        {item.author}
                      </span>
                      <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                        #{item.id}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
