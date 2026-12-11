export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const AUTH_TOKEN_KEY = "stego_auth_token";

export type UserRole = "admin" | "user";
export type UserStatus = "active" | "suspended";
export type StegoOperation = "encode" | "decode";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  operation_count?: number;
  created_at?: string;
  last_login_at?: string | null;
}

export interface SiteSettings {
  max_upload_mb: number;
  maintenance_mode: boolean;
  site_notice: string;
}

export interface StegoRecord {
  id: number;
  operation: StegoOperation;
  cover_filename: string | null;
  secret_filename: string | null;
  output_filename: string | null;
  lsb_bits: number | null;
  psnr_db: number | null;
  payload_bytes: number | null;
  decode_mode: string | null;
  status: string;
  created_at: string;
  user_name?: string;
  user_email?: string;
}

export interface SampleCoverItem {
  id: string;
  author: string;
  width: number;
  height: number;
  thumbnailUrl: string;
  proxyUrl: string;
}

export interface AuditLog {
  id: number;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  target: string | null;
  details: string | null;
  created_at: string;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalOperations: number;
    encodeCount: number;
    decodeCount: number;
    avgPsnr: number | null;
  };
  settings: SiteSettings;
  recentLogs: AuditLog[];
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function normalizeSettings(raw: Partial<SiteSettings> | undefined): SiteSettings {
  const rawMode = raw?.maintenance_mode as boolean | string | undefined;
  return {
    max_upload_mb: Number(raw?.max_upload_mb ?? 10) || 10,
    maintenance_mode: rawMode === true || rawMode === "true",
    site_notice: typeof raw?.site_notice === "string" ? raw.site_notice : "",
  };
}

async function parseErrorDetail(res: Response, fallback: string): Promise<string> {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      const data = await res.json();
      if (typeof data?.detail === "string" && data.detail.trim()) {
        return data.detail;
      }
      if (Array.isArray(data?.detail) && data.detail.length > 0) {
        const first = data.detail[0];
        if (typeof first?.msg === "string") return first.msg;
      }
      if (typeof data?.error === "string" && data.error.trim()) {
        return data.error;
      }
      if (typeof data?.message === "string" && data.message.trim()) {
        return data.message;
      }
    } catch {
      // Fall through to text
    }
  }

  try {
    const text = await res.text();
    if (text.trim()) return text.trim();
  } catch {
    // Ignore
  }
  return fallback;
}

function buildAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const token = getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = buildAuthHeaders(init.headers);
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    const msg = await parseErrorDetail(
      res,
      `Request failed (${res.status} ${res.statusText})`
    );
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

// Auth
export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<{ token: string; user: User }> {
  return apiFetch<{ token: string; user: User }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ token: string; user: User }> {
  return apiFetch<{ token: string; user: User }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function fetchCurrentUser(): Promise<{
  user: User;
  settings: SiteSettings;
}> {
  const data = await apiFetch<{ user: User; settings: SiteSettings }>(
    "/api/auth/me"
  );
  return {
    user: data.user,
    settings: normalizeSettings(data.settings),
  };
}

// Steganography Operations
export async function encodeStegoImage(
  cover: File,
  secret: File
): Promise<{
  blob: Blob;
  bits: string;
  psnr: string;
  recordId: string | null;
}> {
  const form = new FormData();
  form.append("cover", cover);
  form.append("secret", secret);

  const res = await fetch(`${API_BASE}/encode`, {
    method: "POST",
    headers: buildAuthHeaders(),
    body: form,
  });

  if (!res.ok) {
    const msg = await parseErrorDetail(
      res,
      "Could not hide the image. Please try again."
    );
    throw new Error(msg);
  }

  const bits = res.headers.get("X-Stego-Bits") || "1";
  const psnr = res.headers.get("X-Stego-PSNR") || "51.0";
  const recordId = res.headers.get("X-Record-Id");
  const blob = await res.blob();
  return { blob, bits, psnr, recordId };
}

export async function decodeStegoImage(stego: File): Promise<{
  blob: Blob;
  mode: string;
  recordId: string | null;
}> {
  const form = new FormData();
  form.append("stego", stego);

  const res = await fetch(`${API_BASE}/decode`, {
    method: "POST",
    headers: buildAuthHeaders(),
    body: form,
  });

  if (!res.ok) {
    const msg = await parseErrorDetail(
      res,
      "Could not reveal a hidden image from this file."
    );
    throw new Error(msg);
  }

  const mode = res.headers.get("X-Decode-Mode") || "STG2-1bit";
  const recordId = res.headers.get("X-Record-Id");
  const blob = await res.blob();
  return { blob, mode, recordId };
}

// User History Records
export async function fetchUserRecords(params?: {
  search?: string;
  operation?: string;
}): Promise<{ records: StegoRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.operation && params.operation !== "all") {
    qs.set("operation", params.operation);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ records: StegoRecord[] }>(`/api/records${suffix}`);
}

export async function deleteUserRecord(
  id: number
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/api/records/${id}`, {
    method: "DELETE",
  });
}

// External API Sample Covers
export async function fetchSampleCovers(): Promise<{
  source: string;
  items: SampleCoverItem[];
}> {
  return apiFetch<{ source: string; items: SampleCoverItem[] }>(
    "/api/external/sample-covers"
  );
}

export async function fetchSampleCoverFile(id: string): Promise<File> {
  const res = await fetch(
    `${API_BASE}/api/external/sample-cover/${encodeURIComponent(id)}`,
    {
      headers: buildAuthHeaders(),
    }
  );
  if (!res.ok) {
    const msg = await parseErrorDetail(
      res,
      "Could not download sample cover image."
    );
    throw new Error(msg);
  }
  const blob = await res.blob();
  const mime = blob.type || "image/jpeg";
  const ext = mime.includes("png") ? "png" : "jpg";
  return new File([blob], `sample-cover-${id}.${ext}`, { type: mime });
}

// Admin Endpoints
export async function fetchAdminOverview(): Promise<AdminOverview> {
  const data = await apiFetch<AdminOverview>("/api/admin/overview");
  return {
    ...data,
    settings: normalizeSettings(data.settings),
  };
}

export async function fetchAdminUsers(params?: {
  search?: string;
  role?: string;
  status?: string;
}): Promise<{ users: User[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.role && params.role !== "all") qs.set("role", params.role);
  if (params?.status && params.status !== "all") qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ users: User[] }>(`/api/admin/users${suffix}`);
}

export async function updateAdminUser(
  id: number,
  payload: { role?: UserRole; status?: UserStatus }
): Promise<{ user: User }> {
  return apiFetch<{ user: User }>(`/api/admin/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminUser(
  id: number
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/api/admin/users/${id}`, {
    method: "DELETE",
  });
}

export async function fetchAdminRecords(params?: {
  search?: string;
  operation?: string;
}): Promise<{ records: StegoRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.operation && params.operation !== "all") {
    qs.set("operation", params.operation);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ records: StegoRecord[] }>(`/api/admin/records${suffix}`);
}

export async function deleteAdminRecord(
  id: number
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/api/admin/records/${id}`, {
    method: "DELETE",
  });
}

export async function updateAdminSettings(
  settings: SiteSettings
): Promise<{ settings: SiteSettings }> {
  const data = await apiFetch<{ settings: SiteSettings }>(
    "/api/admin/settings",
    {
      method: "PUT",
      body: JSON.stringify(settings),
    }
  );
  return {
    settings: normalizeSettings(data.settings),
  };
}

export async function fetchAdminAuditLogs(params?: {
  search?: string;
}): Promise<{ logs: AuditLog[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ logs: AuditLog[] }>(`/api/admin/audit-logs${suffix}`);
}
