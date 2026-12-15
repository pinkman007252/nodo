import type { NextFunction, Request, Response } from 'express';
import { adminClient } from '../config/supabase.js';
import { ApiError } from '../utils/errors.js';

declare module 'express-serve-static-core' {
  interface Request { user?: { id: string; email?: string }; token?: string }
}

export interface AuthDeps {
  verifyToken(token: string): Promise<{ id: string; email?: string } | null>;
  isAdmin(userId: string): Promise<boolean>;
}

const defaultDeps: AuthDeps = {
  async verifyToken(token) {
    const { data, error } = await adminClient().auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email };
  },
  // Role lives in the database (user_roles). Nothing the client sends can influence it.
  async isAdmin(userId) {
    const { data } = await adminClient().from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').maybeSingle();
    return Boolean(data);
  },
};

let deps: AuthDeps = defaultDeps;
export const setAuthDeps = (d: AuthDeps | null) => { deps = d ?? defaultDeps; };

const bearer = (req: Request) => {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7).trim() : null;
};

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = bearer(req);
    if (!token) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');
    const user = await deps.verifyToken(token);
    if (!user) throw new ApiError(401, 'session_expired', 'Your session has expired. Please sign in again.');
    req.user = user; req.token = token;
    next();
  } catch (e) { next(e); }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = bearer(req);
    if (token) {
      const user = await deps.verifyToken(token);
      if (user) { req.user = user; req.token = token; }
    }
    next();
  } catch (e) { next(e); }
}

export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');
    if (!(await deps.isAdmin(req.user.id))) throw new ApiError(403, 'forbidden', 'Administrator access required.');
    next();
  } catch (e) { next(e); }
}

export const isAdminUser = (id: string) => deps.isAdmin(id);
