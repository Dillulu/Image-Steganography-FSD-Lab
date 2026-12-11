"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  Ban,
  CheckCircle2,
  Database,
  EyeOff,
  FileText,
  Gauge,
  Loader2,
  RefreshCw,
  Save,
  ScanEye,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteAdminRecord,
  deleteAdminUser,
  fetchAdminAuditLogs,
  fetchAdminOverview,
  fetchAdminRecords,
  fetchAdminUsers,
  updateAdminSettings,
  updateAdminUser,
  type AdminOverview,
  type AuditLog,
  type SiteSettings,
  type StegoRecord,
  type User,
} from "@/lib/api";

interface AdminPanelProps {
  currentUser: User;
  onSettingsUpdated?: (settings: SiteSettings) => void;
}

function formatDate(value?: string | null) {
  if (!value) return "Never";
  const date = new Date(value.includes("T") ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminPanel({
  currentUser,
  onSettingsUpdated,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState("overview");
  const [error, setError] = useState<string | null>(null);

  // Overview & Settings
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [settingsForm, setSettingsForm] = useState<SiteSettings>({
    max_upload_mb: 10,
    maintenance_mode: false,
    site_notice: "",
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  // Users
  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "user">("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "suspended"
  >("all");
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(
    null
  );

  // All Records
  const [records, setRecords] = useState<StegoRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordSearch, setRecordSearch] = useState("");
  const [recordOpFilter, setRecordOpFilter] = useState<
    "all" | "encode" | "decode"
  >("all");
  const [deletingRecordId, setDeletingRecordId] = useState<number | null>(null);

  // Audit Logs
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState("");

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
      setSettingsForm(data.settings);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load admin overview."
      );
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const data = await fetchAdminUsers({
        search: userSearch,
        role: roleFilter,
        status: statusFilter,
      });
      setUsers(data.users || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoadingUsers(false);
    }
  }, [userSearch, roleFilter, statusFilter]);

  const loadRecords = useCallback(async () => {
    setLoadingRecords(true);
    setError(null);
    try {
      const data = await fetchAdminRecords({
        search: recordSearch,
        operation: recordOpFilter,
      });
      setRecords(data.records || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load records.");
    } finally {
      setLoadingRecords(false);
    }
  }, [recordSearch, recordOpFilter]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError(null);
    try {
      const data = await fetchAdminAuditLogs({ search: logSearch });
      setLogs(data.logs || []);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load audit logs."
      );
    } finally {
      setLoadingLogs(false);
    }
  }, [logSearch]);

  useEffect(() => {
    if (activeTab !== "overview") return;
    const t = setTimeout(() => void loadOverview(), 0);
    return () => clearTimeout(t);
  }, [activeTab, loadOverview]);

  useEffect(() => {
    if (activeTab !== "users") return;
    const t = setTimeout(() => void loadUsers(), 180);
    return () => clearTimeout(t);
  }, [activeTab, loadUsers]);

  useEffect(() => {
    if (activeTab !== "records") return;
    const t = setTimeout(() => void loadRecords(), 180);
    return () => clearTimeout(t);
  }, [activeTab, loadRecords]);

  useEffect(() => {
    if (activeTab !== "logs") return;
    const t = setTimeout(() => void loadLogs(), 180);
    return () => clearTimeout(t);
  }, [activeTab, loadLogs]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg(null);
    setError(null);
    try {
      const clampedMb = Math.min(25, Math.max(1, Number(settingsForm.max_upload_mb) || 10));
      const res = await updateAdminSettings({
        ...settingsForm,
        max_upload_mb: clampedMb,
      });
      setSettingsForm(res.settings);
      onSettingsUpdated?.(res.settings);
      setSettingsSavedMsg("Settings saved and applied.");
      void loadOverview();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update settings."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleRole = async (target: User) => {
    setBusyUserId(target.id);
    setError(null);
    try {
      const nextRole = target.role === "admin" ? "user" : "admin";
      const res = await updateAdminUser(target.id, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, ...res.user } : u))
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update user role."
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleStatus = async (target: User) => {
    setBusyUserId(target.id);
    setError(null);
    try {
      const nextStatus = target.status === "active" ? "suspended" : "active";
      const res = await updateAdminUser(target.id, { status: nextStatus });
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, ...res.user } : u))
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update user status."
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (id: number) => {
    setBusyUserId(id);
    setError(null);
    setConfirmDeleteUserId(null);
    const prev = users;
    setUsers((curr) => curr.filter((u) => u.id !== id));
    try {
      await deleteAdminUser(id);
    } catch (err: unknown) {
      setUsers(prev);
      setError(err instanceof Error ? err.message : "Failed to delete user.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteAdminRecord = async (id: number) => {
    setDeletingRecordId(id);
    setError(null);
    const prev = records;
    setRecords((curr) => curr.filter((r) => r.id !== id));
    try {
      await deleteAdminRecord(id);
    } catch (err: unknown) {
      setRecords(prev);
      setError(
        err instanceof Error ? err.message : "Failed to delete record."
      );
    } finally {
      setDeletingRecordId(null);
    }
  };

  if (currentUser.role !== "admin") {
    return (
      <section className="studio-surface rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-2">
        <ShieldAlert className="mx-auto h-7 w-7 text-destructive" />
        <h2 className="text-lg font-semibold text-foreground">
          Administrator Access Required
        </h2>
        <p className="text-xs text-muted-foreground">
          You do not have permission to view this section.
        </p>
      </section>
    );
  }

  return (
    <section className="studio-surface rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Admin Control Panel
            </h2>
            <p className="text-xs text-muted-foreground">
              Manage platform users, stego records, system configuration, and
              security audit logs.
            </p>
          </div>
        </div>

        <Badge variant="outline" className="self-start sm:self-auto font-mono">
          RBAC: admin
        </Badge>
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

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val);
          setError(null);
        }}
        className="space-y-6"
      >
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto p-1 gap-1">
          <TabsTrigger value="overview" className="gap-1.5 py-2 text-xs">
            <Gauge className="h-3.5 w-3.5" />
            Overview &amp; Settings
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-1.5 py-2 text-xs">
            <Users className="h-3.5 w-3.5" />
            Users
          </TabsTrigger>
          <TabsTrigger value="records" className="gap-1.5 py-2 text-xs">
            <Database className="h-3.5 w-3.5" />
            All Records
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5 py-2 text-xs">
            <FileText className="h-3.5 w-3.5" />
            Audit Logs
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW & SETTINGS */}
        <TabsContent value="overview" className="space-y-6 mt-0">
          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Loading platform metrics...</span>
            </div>
          ) : (
            <>
              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Total Users</span>
                    <Users className="h-4 w-4 text-primary" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                    {overview?.stats.totalUsers ?? 0}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {overview?.stats.activeUsers ?? 0} active accounts
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Total Operations</span>
                    <Activity className="h-4 w-4 text-primary" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                    {overview?.stats.totalOperations ?? 0}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {overview?.stats.encodeCount ?? 0} encode ·{" "}
                    {overview?.stats.decodeCount ?? 0} decode
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Avg PSNR Quality</span>
                    <Gauge className="h-4 w-4 text-primary" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                    {overview?.stats.avgPsnr !== null &&
                    overview?.stats.avgPsnr !== undefined
                      ? `${Number(overview.stats.avgPsnr).toFixed(1)} dB`
                      : "—"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    1-bit LSB invisibility benchmark
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background/60 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Suspended Users</span>
                    <Ban className="h-4 w-4 text-destructive" />
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                    {overview?.stats.suspendedUsers ?? 0}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Blocked from authentication
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* System Settings Form */}
                <form
                  onSubmit={handleSaveSettings}
                  className="rounded-xl border border-border bg-background/50 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Settings className="h-4 w-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">
                        System Settings
                      </h3>
                    </div>
                    {settingsSavedMsg && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {settingsSavedMsg}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setting-max-mb"
                      className="block text-xs font-medium text-foreground"
                    >
                      Max Upload Size (MB)
                    </label>
                    <input
                      id="setting-max-mb"
                      type="number"
                      min={1}
                      max={25}
                      value={settingsForm.max_upload_mb}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          max_upload_mb: Number(e.target.value),
                        }))
                      }
                      className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setting-notice"
                      className="block text-xs font-medium text-foreground"
                    >
                      Site Notice Banner
                    </label>
                    <input
                      id="setting-notice"
                      type="text"
                      value={settingsForm.site_notice}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          site_notice: e.target.value,
                        }))
                      }
                      placeholder="Announcement shown across the Studio..."
                      className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-foreground">
                        Maintenance Mode
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Blocks non-admin encode &amp; decode requests.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settingsForm.maintenance_mode}
                      onClick={() =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          maintenance_mode: !prev.maintenance_mode,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        settingsForm.maintenance_mode
                          ? "border-primary bg-primary"
                          : "border-border bg-muted"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-background shadow transition-transform ${
                          settingsForm.maintenance_mode
                            ? "translate-x-6"
                            : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <Button
                    type="submit"
                    disabled={savingSettings}
                    className="pressable w-full h-9 text-xs font-semibold"
                  >
                    {savingSettings ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        Saving settings...
                      </>
                    ) : (
                      <>
                        <Save className="mr-2 h-3.5 w-3.5" />
                        Save System Settings
                      </>
                    )}
                  </Button>
                </form>

                {/* Recent Audit Activity */}
                <div className="rounded-xl border border-border bg-background/50 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">
                        Recent Audit Activity
                      </h3>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void loadOverview()}
                      disabled={loadingOverview}
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          loadingOverview ? "animate-spin" : ""
                        }`}
                      />
                    </Button>
                  </div>

                  {!overview?.recentLogs?.length ? (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No recent audit activity recorded.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[270px] overflow-y-auto pr-1">
                      {overview.recentLogs.map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg border border-border bg-card/70 px-3 py-2 text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-medium text-primary">
                              {log.action}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {formatDate(log.created_at)}
                            </span>
                          </div>
                          <p className="text-foreground truncate">
                            {log.actor_name || log.actor_email || "System"}
                            {log.target ? ` -> ${log.target}` : ""}
                          </p>
                          {log.details && (
                            <p className="text-[11px] text-muted-foreground truncate">
                              {log.details}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 2: USERS */}
        <TabsContent value="users" className="space-y-4 mt-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by name or email..."
                className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              {userSearch && (
                <button
                  type="button"
                  onClick={() => setUserSearch("")}
                  aria-label="Clear user search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                {(["all", "admin", "user"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      roleFilter === r
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r === "all" ? "All Roles" : r}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                {(["all", "active", "suspended"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      statusFilter === s
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "all" ? "All Status" : s}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadUsers()}
                disabled={loadingUsers}
                className="h-8"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingUsers ? "animate-spin" : ""}`}
                />
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Ops</th>
                  <th className="px-4 py-3 font-medium">Last Login</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/40">
                {loadingUsers && users.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-4 w-4 animate-spin text-primary" />
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      No users match the selected filters.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    const isBusy = busyUserId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-muted/25">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div>
                              <p className="font-medium text-foreground">
                                {u.name}
                                {isSelf && (
                                  <span className="ml-1.5 text-[10px] font-mono text-primary">
                                    (you)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              u.role === "admin" ? "default" : "secondary"
                            }
                            className="capitalize"
                          >
                            {u.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              u.status === "active"
                                ? "outline"
                                : "destructive"
                            }
                            className="capitalize"
                          >
                            {u.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                          {u.operation_count ?? 0}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {formatDate(u.last_login_at)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={isSelf || isBusy}
                              onClick={() => void handleToggleRole(u)}
                              title={
                                isSelf
                                  ? "Cannot change your own role"
                                  : undefined
                              }
                            >
                              <Shield className="mr-1 h-3 w-3" />
                              {u.role === "admin" ? "Make User" : "Make Admin"}
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={isSelf || isBusy}
                              onClick={() => void handleToggleStatus(u)}
                              title={
                                isSelf
                                  ? "Cannot suspend your own account"
                                  : undefined
                              }
                            >
                              {u.status === "active" ? (
                                <>
                                  <Ban className="mr-1 h-3 w-3 text-destructive" />
                                  Suspend
                                </>
                              ) : (
                                <>
                                  <UserCheck className="mr-1 h-3 w-3 text-primary" />
                                  Activate
                                </>
                              )}
                            </Button>

                            {confirmDeleteUserId === u.id ? (
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="xs"
                                  disabled={isSelf || isBusy}
                                  onClick={() => void handleDeleteUser(u.id)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={isSelf || isBusy}
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                aria-label={`Delete user ${u.email}`}
                                title={
                                  isSelf
                                    ? "Cannot delete your own account"
                                    : "Delete user"
                                }
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* TAB 3: ALL RECORDS */}
        <TabsContent value="records" className="space-y-4 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
                placeholder="Search by user or filename..."
                className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              {recordSearch && (
                <button
                  type="button"
                  onClick={() => setRecordSearch("")}
                  aria-label="Clear record search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                {(["all", "encode", "decode"] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setRecordOpFilter(op)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      recordOpFilter === op
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {op}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadRecords()}
                disabled={loadingRecords}
                className="h-8"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    loadingRecords ? "animate-spin" : ""
                  }`}
                />
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Operation</th>
                  <th className="px-4 py-3 font-medium">Files</th>
                  <th className="px-4 py-3 font-medium">Metrics</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 text-right font-medium">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/40">
                {loadingRecords && records.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-4 w-4 animate-spin text-primary" />
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      No platform records found.
                    </td>
                  </tr>
                ) : (
                  records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">
                          {rec.user_name || "Unknown"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {rec.user_email || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3 max-w-[220px]">
                        <p className="truncate font-medium text-foreground">
                          {rec.cover_filename || rec.output_filename || "—"}
                        </p>
                        {rec.secret_filename && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            Secret: {rec.secret_filename}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {rec.psnr_db !== null && rec.psnr_db !== undefined ? (
                          <span className="text-primary">
                            {Number(rec.psnr_db).toFixed(2)} dB
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            {rec.decode_mode || "—"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {formatDate(rec.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={deletingRecordId === rec.id}
                          onClick={() => void handleDeleteAdminRecord(rec.id)}
                          aria-label={`Delete record ${rec.id}`}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          {deletingRecordId === rec.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* TAB 4: AUDIT LOGS */}
        <TabsContent value="logs" className="space-y-4 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search logs by action, actor, or target..."
                className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              {logSearch && (
                <button
                  type="button"
                  onClick={() => setLogSearch("")}
                  aria-label="Clear log search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadLogs()}
              disabled={loadingLogs}
              className="h-8 self-start sm:self-auto"
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${
                  loadingLogs ? "animate-spin" : ""
                }`}
              />
              Refresh
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/40">
                {loadingLogs && logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-4 w-4 animate-spin text-primary" />
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      No audit logs found.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3 whitespace-nowrap font-mono font-medium text-primary">
                        {log.action}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">
                          {log.actor_name || "System"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {log.actor_email || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-foreground">
                        {log.target || "—"}
                      </td>
                      <td className="px-4 py-3 max-w-[260px] truncate text-muted-foreground">
                        {log.details || "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {formatDate(log.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
