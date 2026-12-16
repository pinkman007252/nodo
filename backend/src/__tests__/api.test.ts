import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { setAuthDeps } from '../middleware/auth.js';

const app = createApp();
afterEach(() => setAuthDeps(null));

const fakeAuth = (admin: boolean) => setAuthDeps({
  verifyToken: async (t) => (t === 'good' ? { id: '11111111-1111-4111-8111-111111111111' } : null),
  isAdmin: async () => admin,
});

describe('platform', () => {
  it('health check', async () => {
    const r = await request(app).get('/health');
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('ok');
  });
  it('unknown route returns consistent JSON error', async () => {
    const r = await request(app).get('/api/nope');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('not_found');
  });
  it('is honest when Supabase is not configured', async () => {
    const r = await request(app).get('/api/categories');
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('not_configured');
  });
});

describe('protected routes', () => {
  it.each(['/api/library/saved', '/api/history', '/api/playlists', '/api/notes', '/api/profile', '/api/videos/recommended', '/api/admin/dashboard'])(
    '%s requires a token', async (p) => {
      const r = await request(app).get(p);
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('unauthenticated');
    });
  it('rejects an expired/invalid token', async () => {
    fakeAuth(false);
    const r = await request(app).get('/api/playlists').set('Authorization', 'Bearer stale');
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('session_expired');
  });
});

describe('admin authorization', () => {
  it('forbids a signed-in non-admin, ignoring client-supplied role hints', async () => {
    fakeAuth(false);
    const r = await request(app).get('/api/admin/dashboard?role=admin')
      .set('Authorization', 'Bearer good').set('X-Role', 'admin');
    expect(r.status).toBe(403);
  });
  it('forbids approve/reject/archive/import for non-admins', async () => {
    fakeAuth(false);
    for (const p of ['approve', 'reject', 'archive', 'import']) {
      const r = await request(app).post(`/api/admin/videos/${p}`).set('Authorization', 'Bearer good').send({});
      expect(r.status).toBe(403);
    }
  });
  it('validates input for admins before touching the database', async () => {
    fakeAuth(true);
    const r = await request(app).post('/api/admin/videos/approve').set('Authorization', 'Bearer good').send({ videoId: 'nope' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('validation_error');
  });
});

describe('input validation', () => {
  it('rejects bad playlist bodies and bad ids', async () => {
    fakeAuth(false);
    const a = await request(app).post('/api/playlists').set('Authorization', 'Bearer good').send({ name: '' });
    expect(a.status).toBe(400);
    const b = await request(app).delete('/api/playlists/not-a-uuid').set('Authorization', 'Bearer good');
    expect(b.status).toBe(400);
  });
  it('rejects invalid search filters', async () => {
    const r = await request(app).get('/api/videos/search?duration=5-10&pageSize=500');
    expect(r.status).toBe(400);
  });
});

describe('CORS', () => {
  it('rejects unknown origins with 403 and allows the configured frontend', async () => {
    const bad = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(bad.status).toBe(403);
    const good = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(good.status).toBe(200);
  });
});
