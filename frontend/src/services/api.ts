import { supabase } from './supabase';
import type { Meta } from '../types';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:4000';
export const API_BASE = BASE;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; params?: Record<string, unknown> } = {}): Promise<{ data: T; meta?: Meta }> {
  const headers: Record<string, string> = {};
  const { data: s } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  if (s.session) headers.Authorization = `Bearer ${s.session.access_token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const qs = opts.params
    ? '?' + new URLSearchParams(Object.entries(opts.params).filter(([, v]) => v !== undefined && v !== '' && v !== null).map(([k, v]) => [k, String(v)]))
    : '';
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}${qs}`, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the NerdStream server. Check your connection and try again.');
  }
  if (res.status === 204) return { data: undefined as T };
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'error', json?.error?.message ?? 'Something went wrong.');
  return json;
}

export const get = <T,>(path: string, params?: Record<string, unknown>) => api<T>(path, { params });
export const send = <T,>(method: string, path: string, body?: unknown) => api<T>(path, { method, body });
