/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  EyeOff,
  History,
  ImagePlus,
  Info,
  Layers,
  Loader2,
  LogOut,
  RotateCcw,
  ScanEye,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PixelFieldBackground } from "@/components/pixel-field-bg";
import { CompareViewer } from "@/components/compare-slider";
import { AuthPanel } from "@/components/auth-panel";
import { SampleCoverPicker } from "@/components/sample-cover-picker";
import { HistoryPanel } from "@/components/history-panel";
import { AdminPanel } from "@/components/admin-panel";
import {
  decodeStegoImage,
  encodeStegoImage,
  fetchCurrentUser,
  getAuthToken,
  setAuthToken,
  type SiteSettings,
  type User,
} from "@/lib/api";

type ActiveView = "studio" | "history" | "admin";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function DropZone({
  title,
  hint,
  maxUploadMb,
  onFile,
  file,
}: {
  title: string;
  hint: string;
  maxUploadMb: number;
  onFile: (f: File | null) => void;
  file: File | null;
}) {
  const [dims, setDims] = useState<string | null>(null);
  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file]
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "image/*": [".png", ".jpg", ".jpeg"] },
    multiple: false,
    onDrop: ([f]) => {
      if (f) {
        setDims(null);
        onFile(f);
      }
    },
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">{title}</span>
        {file && (
          <button
            type="button"
            onClick={() => {
              setDims(null);
              onFile(null);
            }}
            className="pressable inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            Remove
          </button>
        )}
      </div>

      <div
        {...getRootProps()}
        className={`group relative flex min-h-[212px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors duration-150 ${
          isDragActive
            ? "border-primary bg-primary/8"
            : file
            ? "border-primary/45 bg-muted/25 hover:border-primary/70"
            : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/35"
        }`}
      >
        <input {...getInputProps()} />
        {file && previewUrl ? (
          <div className="w-full space-y-2.5">
            <img
              src={previewUrl}
              alt={`${title} preview`}
              onLoad={(e) => {
                const img = e.currentTarget;
                setDims(`${img.naturalWidth} × ${img.naturalHeight}`);
              }}
              className="mx-auto max-h-40 rounded-lg object-contain"
            />
            <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <span className="max-w-[180px] truncate font-medium text-foreground">
                {file.name}
              </span>
              <span className="font-mono tabular-nums">
                {formatBytes(file.size)}
              </span>
              {dims && <span className="font-mono tabular-nums">{dims}</span>}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 text-muted-foreground">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-background/80 text-primary transition-transform duration-150 group-hover:scale-105">
              <ImagePlus className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                {isDragActive ? "Drop image right here" : hint}
              </p>
              <p className="text-xs text-muted-foreground">
                PNG or JPG, up to {maxUploadMb} MB
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  // Auth & session state
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [activeView, setActiveView] = useState<ActiveView>("studio");

  // Studio encode/decode state
  const [cover, setCover] = useState<File | null>(null);
  const [secret, setSecret] = useState<File | null>(null);
  const [stego, setStego] = useState<string | null>(null);
  const [stegoBlob, setStegoBlob] = useState<Blob | null>(null);
  const [encodeMeta, setEncodeMeta] = useState<{
    bits: string;
    psnr: string;
  } | null>(null);

  const [stegoInput, setStegoInput] = useState<File | null>(null);
  const [recovered, setRecovered] = useState<string | null>(null);
  const [recoveredBlob, setRecoveredBlob] = useState<Blob | null>(null);
  const [decodeMode, setDecodeMode] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coverUrl = useMemo(
    () => (cover ? URL.createObjectURL(cover) : null),
    [cover]
  );
  const stegoInputUrl = useMemo(
    () => (stegoInput ? URL.createObjectURL(stegoInput) : null),
    [stegoInput]
  );

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      queueMicrotask(() => setCheckingSession(false));
      return;
    }

    let cancelled = false;
    fetchCurrentUser()
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        setSettings(res.settings);
      })
      .catch(() => {
        if (cancelled) return;
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (coverUrl) URL.revokeObjectURL(coverUrl);
    };
  }, [coverUrl]);

  useEffect(() => {
    return () => {
      if (stegoInputUrl) URL.revokeObjectURL(stegoInputUrl);
    };
  }, [stegoInputUrl]);

  const handleAuthenticated = async (token: string, authedUser: User) => {
    setAuthToken(token);
    setUser(authedUser);
    setActiveView("studio");
    setError(null);
    try {
      const me = await fetchCurrentUser();
      setUser(me.user);
      setSettings(me.settings);
    } catch {
      // Keep authenticated user if settings fetch fails
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setSettings(null);
    setActiveView("studio");
    setError(null);
    resetEncode();
    resetDecode();
  };

  const handleEncode = async () => {
    if (!cover || !secret) return;
    setLoading(true);
    setError(null);
    try {
      const result = await encodeStegoImage(cover, secret);
      if (stego) URL.revokeObjectURL(stego);
      setStegoBlob(result.blob);
      setStego(URL.createObjectURL(result.blob));
      setEncodeMeta({ bits: result.bits, psnr: result.psnr });
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Connection failed. Make sure the backend server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDecode = async () => {
    if (!stegoInput) return;
    setLoading(true);
    setError(null);
    try {
      const result = await decodeStegoImage(stegoInput);
      if (recovered) URL.revokeObjectURL(recovered);
      setRecoveredBlob(result.blob);
      setRecovered(URL.createObjectURL(result.blob));
      setDecodeMode(result.mode);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Connection failed. Make sure the backend server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resetEncode = () => {
    setCover(null);
    setSecret(null);
    if (stego) URL.revokeObjectURL(stego);
    setStego(null);
    setStegoBlob(null);
    setEncodeMeta(null);
    setError(null);
  };

  const resetDecode = () => {
    setStegoInput(null);
    if (recovered) URL.revokeObjectURL(recovered);
    setRecovered(null);
    setRecoveredBlob(null);
    setDecodeMode(null);
    setError(null);
  };

  const maxUploadMb = settings?.max_upload_mb ?? 10;

  return (
    <main className="relative min-h-screen px-4 py-8 sm:px-6 sm:py-12">
      <PixelFieldBackground />

      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/12 text-primary">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="3"
                  y="3"
                  width="14"
                  height="14"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="1.9"
                />
                <rect
                  x="9"
                  y="9"
                  width="12"
                  height="12"
                  rx="3"
                  fill="currentColor"
                  fillOpacity="0.2"
                  stroke="currentColor"
                  strokeWidth="1.9"
                />
                <circle cx="15" cy="15" r="2" fill="currentColor" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Image Steganography
              </h1>
              <p className="text-sm text-muted-foreground">
                Hide a secret image inside any photo with zero visible trace, and
                recover it cleanly in one click.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            {user ? (
              <>
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs">
                  <span className="font-medium text-foreground max-w-[140px] truncate">
                    {user.name}
                  </span>
                  <Badge
                    variant={user.role === "admin" ? "default" : "secondary"}
                    className="h-4 px-1.5 text-[10px] capitalize"
                  >
                    {user.role}
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSignOut}
                  className="pressable h-8 gap-1.5 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </>
            ) : (
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                <span>Zero-Ghosting Engine</span>
              </div>
            )}
            <ThemeToggle />
          </div>
        </header>

        {/* Session Check / Auth Gate / Authenticated Workspace */}
        {checkingSession ? (
          <section className="studio-surface rounded-2xl border border-border bg-card p-12 flex items-center justify-center gap-2.5 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>Restoring session...</span>
          </section>
        ) : !user ? (
          <AuthPanel onAuthenticated={handleAuthenticated} />
        ) : (
          <div className="space-y-6">
            {/* SPA Navigation Bar */}
            <nav
              aria-label="Workspace navigation"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/85 px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView("studio");
                    setError(null);
                  }}
                  className={`pressable inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeView === "studio"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Studio
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveView("history");
                    setError(null);
                  }}
                  className={`pressable inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeView === "history"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  My History
                </button>

                {user.role === "admin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView("admin");
                      setError(null);
                    }}
                    className={`pressable inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      activeView === "admin"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin Panel
                  </button>
                )}
              </div>

              <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground px-2">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Zero-Ghosting Engine · Max {maxUploadMb} MB
              </span>
            </nav>

            {/* Optional Maintenance / Site Notice Banners */}
            {settings?.maintenance_mode && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-600 dark:text-amber-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Maintenance Mode Active:</span>{" "}
                  Non-admin encode and decode requests are temporarily paused.
                </div>
              </div>
            )}

            {settings?.site_notice && settings.site_notice.trim() && (
              <div className="flex items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/8 px-4 py-2.5 text-xs text-foreground">
                <Info className="h-4 w-4 shrink-0 text-primary" />
                <span>{settings.site_notice}</span>
              </div>
            )}

            {/* Studio Error Alert */}
            {error && activeView === "studio" && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                  className="text-destructive/80 hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Active View Content */}
            {activeView === "studio" && (
              <section className="studio-surface rounded-2xl border border-border bg-card p-5 sm:p-7">
                <Tabs
                  defaultValue="encode"
                  onValueChange={() => setError(null)}
                  className="space-y-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
                    <TabsList className="grid w-full sm:w-[320px] grid-cols-2 h-10">
                      <TabsTrigger value="encode" className="gap-2 text-sm">
                        <EyeOff className="h-4 w-4" />
                        Hide image
                      </TabsTrigger>
                      <TabsTrigger value="decode" className="gap-2 text-sm">
                        <ScanEye className="h-4 w-4" />
                        Reveal image
                      </TabsTrigger>
                    </TabsList>

                    <p className="text-xs text-muted-foreground">
                      Operations are logged to your personal history.
                    </p>
                  </div>

                  {/* ENCODE TAB */}
                  <TabsContent value="encode" className="space-y-6 mt-0">
                    <SampleCoverPicker
                      disabled={loading}
                      onSelectCover={(file) => {
                        setCover(file);
                        if (stego) URL.revokeObjectURL(stego);
                        setStego(null);
                        setStegoBlob(null);
                        setEncodeMeta(null);
                        setError(null);
                      }}
                    />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <DropZone
                        title="1. Cover image (Visible photo)"
                        hint="Drop cover photo or click to browse"
                        maxUploadMb={maxUploadMb}
                        onFile={(f) => {
                          setCover(f);
                          if (!f) {
                            setStego(null);
                            setStegoBlob(null);
                            setEncodeMeta(null);
                          }
                        }}
                        file={cover}
                      />
                      <DropZone
                        title="2. Secret image (To hide inside)"
                        hint="Drop secret image or click to browse"
                        maxUploadMb={maxUploadMb}
                        onFile={(f) => {
                          setSecret(f);
                          if (!f) {
                            setStego(null);
                            setStegoBlob(null);
                            setEncodeMeta(null);
                          }
                        }}
                        file={secret}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        size="lg"
                        className="pressable flex-1 min-w-[200px] h-11 text-sm font-semibold"
                        disabled={!cover || !secret || loading}
                        onClick={handleEncode}
                      >
                        {loading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Hiding secret image...
                          </>
                        ) : (
                          <>
                            <EyeOff className="mr-2 h-4 w-4" />
                            Hide secret image
                          </>
                        )}
                      </Button>

                      {(cover || secret || stego) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="pressable h-11"
                          onClick={resetEncode}
                          disabled={loading}
                        >
                          <RotateCcw className="mr-2 h-4 w-4" />
                          Reset
                        </Button>
                      )}
                    </div>

                    {stego && coverUrl && (
                      <div className="animate-result-reveal space-y-4 pt-5 border-t border-border">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <CheckCircle2 className="h-4 w-4 text-primary" />
                            <span>Stego image ready</span>
                            {encodeMeta && (
                              <span className="ml-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary tabular-nums">
                                {encodeMeta.bits}-bit LSB · {encodeMeta.psnr} dB
                              </span>
                            )}
                          </div>

                          <Button
                            type="button"
                            variant="default"
                            className="pressable"
                            onClick={() =>
                              stegoBlob && download(stegoBlob, "stego.png")
                            }
                          >
                            <Download className="mr-2 h-4 w-4" />
                            Download stego.png
                          </Button>
                        </div>

                        <CompareViewer
                          beforeSrc={coverUrl}
                          afterSrc={stego}
                          beforeLabel="Original Cover"
                          afterLabel="Stego Image (Hidden Inside)"
                          allowSlider={true}
                        />
                      </div>
                    )}
                  </TabsContent>

                  {/* DECODE TAB */}
                  <TabsContent value="decode" className="space-y-6 mt-0">
                    <DropZone
                      title="Stego image (PNG created by this tool)"
                      hint="Drop stego PNG here or click to browse"
                      maxUploadMb={maxUploadMb}
                      onFile={(f) => {
                        setStegoInput(f);
                        if (!f) {
                          setRecovered(null);
                          setRecoveredBlob(null);
                          setDecodeMode(null);
                        }
                      }}
                      file={stegoInput}
                    />

                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        size="lg"
                        className="pressable flex-1 min-w-[200px] h-11 text-sm font-semibold"
                        disabled={!stegoInput || loading}
                        onClick={handleDecode}
                      >
                        {loading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Extracting hidden image...
                          </>
                        ) : (
                          <>
                            <ScanEye className="mr-2 h-4 w-4" />
                            Reveal hidden image
                          </>
                        )}
                      </Button>

                      {(stegoInput || recovered) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="pressable h-11"
                          onClick={resetDecode}
                          disabled={loading}
                        >
                          <RotateCcw className="mr-2 h-4 w-4" />
                          Reset
                        </Button>
                      )}
                    </div>

                    {recovered && stegoInputUrl && (
                      <div className="animate-result-reveal space-y-4 pt-5 border-t border-border">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <CheckCircle2 className="h-4 w-4 text-primary" />
                            <span>Hidden image recovered</span>
                            {decodeMode && (
                              <span className="ml-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary">
                                {decodeMode}
                              </span>
                            )}
                          </div>

                          <Button
                            type="button"
                            variant="default"
                            className="pressable"
                            onClick={() =>
                              recoveredBlob &&
                              download(recoveredBlob, "recovered.png")
                            }
                          >
                            <Download className="mr-2 h-4 w-4" />
                            Download recovered.png
                          </Button>
                        </div>

                        <CompareViewer
                          beforeSrc={stegoInputUrl}
                          afterSrc={recovered}
                          beforeLabel="Stego Input"
                          afterLabel="Recovered Secret Image"
                          allowSlider={false}
                        />
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </section>
            )}

            {activeView === "history" && <HistoryPanel />}

            {activeView === "admin" && user.role === "admin" && (
              <AdminPanel
                currentUser={user}
                onSettingsUpdated={(next) => setSettings(next)}
              />
            )}
          </div>
        )}

        {/* Team Project Attribution Bar */}
        <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border bg-card/80 px-5 py-4 text-xs">
          <div className="flex items-center gap-2.5 text-foreground">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-foreground">
                Team Project — Full Stack Development Lab (CS-301L)
              </p>
              <p className="text-muted-foreground">
                Air University, Kamra Campus
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-3 py-1.5 font-medium text-foreground">
              <span>Hamza Tahir</span>
              <span className="font-mono text-primary tabular-nums">
                225193
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-3 py-1.5 font-medium text-foreground">
              <span>Haseeb Khan</span>
              <span className="font-mono text-primary tabular-nums">
                225199
              </span>
            </span>
          </div>
        </footer>
      </div>
    </main>
  );
}
