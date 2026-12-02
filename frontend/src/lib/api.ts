const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined" || typeof window.localStorage?.getItem !== "function") {
    return null;
  }
  return window.localStorage.getItem("veridrug_token");
}

export function setStoredToken(token: string | null) {
  if (typeof window === "undefined" || typeof window.localStorage?.setItem !== "function") {
    return;
  }
  if (token) {
    window.localStorage.setItem("veridrug_token", token);
  } else {
    window.localStorage.removeItem("veridrug_token");
  }
}

function formatErrorDetail(body: unknown, fallbackStatus: number): string {
  if (!body || typeof body !== "object") {
    return `Request failed (${fallbackStatus})`;
  }
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail)) {
    const msgs = detail.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const loc = Array.isArray((item as { loc?: unknown }).loc)
          ? (item as { loc: unknown[] }).loc.filter((p) => p !== "body").join(".")
          : "";
        const msg = (item as { msg?: string }).msg || "Invalid value";
        return loc ? `${loc}: ${msg}` : msg;
      }
      return String(item);
    });
    return msgs.join(" · ");
  }
  return JSON.stringify(body);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
      setStoredToken(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("veridrug:unauthorized"));
      }
    }

    let detail = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        detail = formatErrorDetail(parsed, res.status);
      } catch {
        detail = text || detail;
      }
    } catch {
      detail = `Request failed (${res.status})`;
    }
    throw new ApiError(res.status, detail);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function downloadAuthenticatedFile(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    let detail = `Download failed (${res.status})`;
    try {
      const parsed = await res.json();
      detail = formatErrorDetail(parsed, res.status);
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, detail);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export { API_BASE };
