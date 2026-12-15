import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };

/** Convert a Supabase/PostgREST error into an ApiError without leaking internals. */
export function dbError(error: { code?: string; message?: string } | null): never {
  if (error?.code === '23505') throw new ApiError(409, 'duplicate', 'This item already exists.');
  if (error?.code === '23503') throw new ApiError(400, 'invalid_reference', 'A referenced item does not exist.');
  if (error?.code === '42501') throw new ApiError(403, 'forbidden', 'You do not have access to this resource.');
  console.error('[db]', error?.code, error?.message);
  throw new ApiError(500, 'database_error', 'A database error occurred.');
}

export function notFound(_req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, 'not_found', 'Route not found.'));
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: { code: 'validation_error', message: 'Invalid input.', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    });
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  console.error('[unhandled]', err instanceof Error ? err.message : err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong.' } });
}

export const ok = (res: Response, data: unknown, meta?: Record<string, unknown>) =>
  res.json(meta ? { data, meta } : { data });
