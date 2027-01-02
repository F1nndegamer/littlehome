import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, signedIn } from './helpers';

describe('Quick mood check-in', () => {
  it('saves one click, allows many per day with a 15 minute gap, and keeps check-ins editable', async () => {
    const { app, db } = await makeApp();
    const agent = await signedIn(app);

    let state = (await agent.get('/api/mood')).body;
    expect(state.canCheckIn).toBe(true);
    expect(state.retryAfterSeconds).toBe(0);
    expect(state.cooldownMinutes).toBe(15);
    expect(state.today).toEqual([]);
    expect(state.latest).toBeNull();

    // One click saves one mood.
    const first = await agent.post('/api/mood').send({ mood: 4 });
    expect(first.status).toBe(201);
    expect(first.body.item.mood).toBe(4);
    expect(first.body.today).toHaveLength(1);
    expect(first.body.today[0].mood).toBe(4);
    expect(first.body.canCheckIn).toBe(false);
    expect(first.body.retryAfterSeconds).toBeGreaterThan(840);
    expect(first.body.retryAfterSeconds).toBeLessThanOrEqual(900);
    const firstId = first.body.item.id;
    const firstCreatedAt = first.body.item.createdAt;

    // A second check-in within 15 minutes is refused.
    const blocked = await agent.post('/api/mood').send({ mood: 2 });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/check in again in \d+ minutes?/);
    expect((await agent.get('/api/mood')).body.today).toHaveLength(1);

    // Editing changes the saved mood in place and does not start a new check-in or reset the wait.
    const edited = await agent.patch(`/api/mood/${firstId}`).send({ mood: 5 });
    expect(edited.status).toBe(200);
    expect(edited.body.item.mood).toBe(5);
    expect(edited.body.item.createdAt).toBe(firstCreatedAt);
    expect(edited.body.today).toHaveLength(1);
    expect(edited.body.today[0].mood).toBe(5);
    expect(edited.body.canCheckIn).toBe(false);
    expect((db.prepare('SELECT COUNT(*) AS c FROM mood_checkins').get() as { c: number }).c).toBe(1);

    // 14 minutes after the last check-in is still too early.
    db.prepare('UPDATE mood_checkins SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 14 * 60_000).toISOString(), firstId);
    await agent.post('/api/mood').send({ mood: 3 }).expect(429);

    // After 15 minutes another check-in is allowed on the same day.
    db.prepare('UPDATE mood_checkins SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 15 * 60_000 - 1000).toISOString(), firstId);
    const second = await agent.post('/api/mood').send({ mood: 2 });
    expect(second.status).toBe(201);
    expect(second.body.today).toHaveLength(2);
    expect(second.body.today.map((m: { mood: number }) => m.mood)).toEqual([2, 5]);
    expect(second.body.canCheckIn).toBe(false);

    // Older check-ins can be edited too.
    await agent.patch(`/api/mood/${firstId}`).send({ mood: 3 }).expect(200);
    state = (await agent.get('/api/mood')).body;
    expect(state.today).toHaveLength(2);
    expect(state.today.find((m: { id: string }) => m.id === firstId).mood).toBe(3);

    // Check-ins from other days stay out of today's list.
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string };
    db.prepare('INSERT INTO mood_checkins (id, user_id, date, mood, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      'old-mood', user.id, '2000-01-01', 1, '2000-01-01T10:00:00.000Z', '2000-01-01T10:00:00.000Z',
    );
    state = (await agent.get('/api/mood')).body;
    expect(state.today).toHaveLength(2);

    // Another user's check-in cannot be read or edited.
    db.prepare('INSERT INTO mood_checkins (id, user_id, date, mood, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      'other-mood', 'someone-else', state.date, 1, new Date().toISOString(), new Date().toISOString(),
    );
    await agent.patch('/api/mood/other-mood').send({ mood: 5 }).expect(404);
    expect((await agent.get('/api/mood')).body.today).toHaveLength(2);

    // Bad input and missing check-ins.
    await agent.post('/api/mood').send({ mood: 0 }).expect(400);
    await agent.post('/api/mood').send({ mood: 6 }).expect(400);
    await agent.post('/api/mood').send({ mood: 2.5 }).expect(400);
    await agent.post('/api/mood').send({}).expect(400);
    await agent.patch(`/api/mood/${firstId}`).send({ mood: 9 }).expect(400);
    await agent.patch('/api/mood/missing').send({ mood: 3 }).expect(404);
  });

  it('keeps the 15 minute wait across midnight and lists only today', async () => {
    const { app, db } = await makeApp();
    const agent = await signedIn(app);
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string };

    // A check-in from five minutes ago on a previous day still blocks a new one today.
    const stamp = new Date(Date.now() - 5 * 60_000).toISOString();
    db.prepare('INSERT INTO mood_checkins (id, user_id, date, mood, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      'last-night', user.id, '2000-01-01', 4, stamp, stamp,
    );
    const state = (await agent.get('/api/mood')).body;
    expect(state.today).toEqual([]);
    expect(state.canCheckIn).toBe(false);
    expect(state.retryAfterSeconds).toBeGreaterThan(540);
    expect(state.retryAfterSeconds).toBeLessThanOrEqual(600);
    await agent.post('/api/mood').send({ mood: 2 }).expect(429);

    // Exactly 15 minutes later it is allowed and lands in today's list.
    db.prepare('UPDATE mood_checkins SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 15 * 60_000).toISOString(), 'last-night');
    const created = await agent.post('/api/mood').send({ mood: 3 });
    expect(created.status).toBe(201);
    expect(created.body.today).toHaveLength(1);
    expect(created.body.today[0].mood).toBe(3);
    expect(created.body.latest.id).toBe(created.body.item.id);
  });

  it('requires sign-in', async () => {
    const { app } = await makeApp();
    await request(app).get('/api/mood').expect(401);
    await request(app).post('/api/mood').send({ mood: 3 }).expect(401);
    await request(app).patch('/api/mood/x').send({ mood: 3 }).expect(401);
  });
});
