import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { clearStudyRooms } from '../routes/study.js';

const app = createApp();

describe('study rooms (watch party)', () => {
  beforeEach(() => clearStudyRooms());

  it('creates a room with a 6-character code, joins, queues, syncs playback, and chats', async () => {
    const created = await request(app).post('/api/study/rooms').send({
      hostName: 'Zameer',
      isPublic: true,
      participantId: 'p1',
      video: {
        id: 'v1',
        youtube_video_id: 'VMj-3S1tku0',
        title: 'Building micrograd',
        channel_name: 'Andrej Karpathy',
        duration_seconds: 8752,
        queuedBy: 'Zameer',
      },
    });
    expect(created.status).toBe(201);
    const code = created.body.data.code as string;
    expect(code).toMatch(/^[a-z0-9]{6}$/);
    expect(created.body.data.currentVideo.title).toBe('Building micrograd');

    const pub = await request(app).get('/api/study/rooms');
    expect(pub.status).toBe(200);
    expect(pub.body.data.some((r: any) => r.code === code)).toBe(true);

    const joined = await request(app).post(`/api/study/rooms/${code}/join`).send({
      participantId: 'p2',
      name: 'Alex',
    });
    expect(joined.status).toBe(200);
    expect(joined.body.data.participants).toHaveLength(2);

    const queued = await request(app).post(`/api/study/rooms/${code}/queue`).send({
      url: 'https://www.youtube.com/watch?v=spUNpyF58BY',
      queuedBy: 'Alex',
    });
    expect(queued.status).toBe(200);
    expect(queued.body.data.queue).toHaveLength(1);
    expect(queued.body.data.queue[0].youtube_video_id).toBe('spUNpyF58BY');

    const synced = await request(app).patch(`/api/study/rooms/${code}`).send({
      playing: true,
      positionSeconds: 120,
    });
    expect(synced.status).toBe(200);
    expect(synced.body.data.playing).toBe(true);
    expect(synced.body.data.positionSeconds).toBe(120);

    const msg = await request(app).post(`/api/study/rooms/${code}/messages`).send({
      senderId: 'p2',
      senderName: 'Alex',
      text: 'hi everyone',
    });
    expect(msg.status).toBe(201);
    expect(msg.body.data.messages.some((m: any) => m.text === 'hi everyone')).toBe(true);

    const skipped = await request(app).post(`/api/study/rooms/${code}/messages`).send({
      senderId: 'p1',
      senderName: 'Zameer',
      text: '!next',
    });
    expect(skipped.status).toBe(201);
    expect(skipped.body.data.currentVideo.youtube_video_id).toBe('spUNpyF58BY');
    expect(skipped.body.data.queue).toHaveLength(0);
  });

  it('rejects malformed codes and invalid YouTube URLs', async () => {
    const badCode = await request(app).get('/api/study/rooms/bad');
    expect(badCode.status).toBe(400);

    const created = await request(app).post('/api/study/rooms').send({ hostName: 'Zameer' });
    const code = created.body.data.code;
    const badUrl = await request(app).post(`/api/study/rooms/${code}/queue`).send({ url: 'https://example.com/nope' });
    expect(badUrl.status).toBe(400);
  });

  it('closes and removes a public study room once everyone leaves', async () => {
    const created = await request(app).post('/api/study/rooms').send({
      hostName: 'Zameer',
      isPublic: true,
      participantId: 'host-1',
    });
    const code = created.body.data.code as string;

    await request(app).post(`/api/study/rooms/${code}/join`).send({
      participantId: 'guest-2',
      name: 'Guest2',
    });

    let pub = await request(app).get('/api/study/rooms');
    expect(pub.body.data).toHaveLength(1);
    expect(pub.body.data[0].participantCount).toBe(2);

    const afterOneLeaves = await request(app).post(`/api/study/rooms/${code}/leave`).send({
      participantId: 'guest-2',
    });
    expect(afterOneLeaves.status).toBe(200);
    expect(afterOneLeaves.body.data.closed).toBe(false);

    pub = await request(app).get('/api/study/rooms');
    expect(pub.body.data).toHaveLength(1);
    expect(pub.body.data[0].participantCount).toBe(1);

    const afterAllLeave = await request(app).post(`/api/study/rooms/${code}/leave`).send({
      participantId: 'host-1',
    });
    expect(afterAllLeave.status).toBe(200);
    expect(afterAllLeave.body.data.closed).toBe(true);

    pub = await request(app).get('/api/study/rooms');
    expect(pub.body.data).toHaveLength(0);

    const fetchClosed = await request(app).get(`/api/study/rooms/${code}`);
    expect(fetchClosed.status).toBe(404);
  });
});
