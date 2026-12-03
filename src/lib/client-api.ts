"use client";

/** Typed fetch helpers for the SPA. Cookies authenticate; bearer for MCP/sync. */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { message: text };
  }
  if (!res.ok) {
    const b = body as { error?: string; message?: string } | null;
    throw new ApiError(res.status, b?.error ?? b?.message ?? `HTTP ${res.status}`);
  }
  return body as T;
}

export async function api<T = Record<string, unknown>>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  return parse<T>(res);
}

export async function apiUpload<T = Record<string, unknown>>(
  path: string,
  form: FormData,
  bearer?: string,
): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
    body: form,
  });
  return parse<T>(res);
}
