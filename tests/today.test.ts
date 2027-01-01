import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, signedIn } from './helpers';

describe('Today flow', () => {
  it('walks through habits, a journal line, a top task and closing the day', async () => {
    const { app, db } = await makeApp();
    const agent = await signedIn(app);

    const habit = await agent.post('/api/habits').send({ name: 'Drink water' });
    expect(habit.status).toBe(201);

    let today = (await agent.get('/api/today')).body;
    expect(today.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(today.habits).toHaveLength(1);
    expect(today.habits[0].done).toBe(false);
    expect(today.closed).toBe(false);

    // 1. Habit check
    await agent.post(`/api/habits/${habit.body.item.id}/toggle`).send({ date: today.date }).expect(200);
    today = (await agent.get('/api/today')).body;
    expect(today.habits[0].done).toBe(true);

    // 2. Journal line saves once and edits in place
    const line = await agent.post('/api/today/journal-line').send({ text: 'A calm morning walk.' });
    expect(line.status).toBe(200);
    expect(line.body.journalLine.text).toBe('A calm morning walk.');
    const lineId = line.body.journalLine.entryId;
    const line2 = await agent.post('/api/today/journal-line').send({ text: 'A calm morning walk, then tea.' });
    expect(line2.body.journalLine.entryId).toBe(lineId);
    const lineCount = db.prepare(`SELECT COUNT(*) AS c FROM journal_entries WHERE title LIKE 'A line for today%'`).get() as { c: number };
    expect(lineCount.c).toBe(1);
    await agent.post('/api/today/journal-line').send({ text: '   ' }).expect(400);

    // 3. Top task
    const task = await agent.post('/api/tasks').send({ title: 'Finish the report' });
    const taskId = task.body.item.id;
    await agent.put('/api/today/top-task').send({ taskId: 'missing-task' }).expect(404);
    const picked = await agent.put('/api/today/top-task').send({ taskId });
    expect(picked.status).toBe(200);
    expect(picked.body.topTask.title).toBe('Finish the report');

    // 4. Close the day
    await agent.post('/api/today/close').send({ wentWell: '', hard: '', tomorrow: '' }).expect(400);
    const closed = await agent.post('/api/today/close').send({
      wentWell: 'Finished two chapters.',
      hard: 'Started late.',
      tomorrow: 'Write the intro first.',
      tomorrowTaskId: taskId,
    });
    expect(closed.status).toBe(201);
    expect(closed.body.today.closed).toBe(true);
    expect(closed.body.today.close.taskId).toBe(taskId);
    expect(closed.body.tomorrow).toBe(closed.body.today.tomorrow);

    const entry = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(closed.body.entryId) as Record<string, string>;
    expect(entry.title).toMatch(/^End of day · /);
    expect(entry.mode).toBe('guided');
    expect(entry.entry_date).toBe(today.date);
    expect(entry.content_text).toContain('What went well today?');
    expect(entry.content_text).toContain('What was hard today?');
    expect(entry.content_text).toContain('One thing for tomorrow');
    expect(entry.content_text).toContain('Finished two chapters.');

    const moved = db.prepare('SELECT due_date FROM tasks WHERE id = ?').get(taskId) as { due_date: string };
    expect(moved.due_date).toBe(closed.body.tomorrow);

    // Closing again edits the same entry instead of adding a duplicate.
    const again = await agent.post('/api/today/close').send({ wentWell: 'Updated answer.', hard: '', tomorrow: '', tomorrowTaskId: null });
    expect(again.status).toBe(201);
    expect(again.body.entryId).toBe(closed.body.entryId);
    const closeCount = db.prepare(`SELECT COUNT(*) AS c FROM journal_entries WHERE title LIKE 'End of day%'`).get() as { c: number };
    expect(closeCount.c).toBe(1);
    const updated = db.prepare('SELECT content_text FROM journal_entries WHERE id = ?').get(closed.body.entryId) as { content_text: string };
    expect(updated.content_text).toContain('Updated answer.');
    expect(updated.content_text).not.toContain('Finished two chapters.');
  });

  it('requires sign-in', async () => {
    const { app } = await makeApp();
    await request(app).get('/api/today').expect(401);
    await request(app).get('/api/notifications/status').expect(401);
  });
});

describe('Push notifications and reminders', () => {
  const sub = {
    endpoint: 'https://push.example.test/send/abc123',
    keys: { p256dh: 'B'.repeat(40), auth: 'C'.repeat(16) },
  };

  it('stores, counts and removes device subscriptions', async () => {
    const { app } = await makeApp();
    const agent = await signedIn(app);

    const key = await agent.get('/api/notifications/key');
    expect(key.status).toBe(200);
    expect(typeof key.body.publicKey).toBe('string');
    expect(key.body.publicKey.length).toBeGreaterThan(40);

    await agent.post('/api/notifications/test').send({}).expect(400); // no device yet
    await agent.post('/api/notifications/subscribe').send({ endpoint: 'http://insecure.test/x', keys: sub.keys }).expect(400);
    await agent.post('/api/notifications/subscribe').send(sub).expect(200);
    await agent.post('/api/notifications/subscribe').send(sub).expect(200);
    expect((await agent.get('/api/notifications/status')).body.devices).toBe(1);

    await agent.post('/api/notifications/unsubscribe').send({ endpoint: sub.endpoint }).expect(200);
    expect((await agent.get('/api/notifications/status')).body.devices).toBe(0);
  });

  it('saves reminder settings and rejects bad times', async () => {
    const { app } = await makeApp();
    const agent = await signedIn(app);
    const reminders = {
      morningEnabled: true, morningTime: '08:00',
      eveningEnabled: true, eveningTime: '21:30',
      weeklyEnabled: true, weeklyTime: '17:00',
    };
    await agent.put('/api/settings').send({ reminders }).expect(200);
    expect((await agent.get('/api/settings')).body.reminders).toEqual(reminders);
    await agent.put('/api/settings').send({ reminders: { ...reminders, morningTime: '25:00' } }).expect(400);
    await agent.put('/api/settings').send({ reminders: { ...reminders, eveningTime: '9pm' } }).expect(400);
  });

  it('sends morning, evening and Sunday weekly reminders once, with real numbers', async () => {
    const { app, db } = await makeApp();
    const agent = await signedIn(app);
    const { runReminderCheck } = await import('../server/reminders.js');

    // Sunday 3 January 2027, 09:00 UTC.
    const sunday = new Date('2027-01-03T09:00:00Z');
    const settings = { morningEnabled: true, morningTime: '09:00', eveningEnabled: true, eveningTime: '09:00', weeklyEnabled: true, weeklyTime: '09:00' };
    await agent.put('/api/settings').send({ reminders: settings }).expect(200);

    // No device registered -> nothing is sent.
    const calls: { userId: string; payload: { title: string; body: string; url?: string } }[] = [];
    const send = async (_db: unknown, userId: string, payload: { title: string; body: string; url?: string }) => { calls.push({ userId, payload }); };
    expect(await runReminderCheck(db, { now: sunday, send, timeZone: 'UTC' })).toHaveLength(0);

    await agent.post('/api/notifications/subscribe').send(sub).expect(200);

    // Seed a little real data for the week.
    await agent.post('/api/journal/entries').send({ title: 'Sunday note', contentHtml: '<p>Hello</p>', entryDate: '2027-01-03' }).expect(201);
    const task = await agent.post('/api/tasks').send({ title: 'Do the thing', dueDate: '2027-01-03' });
    await agent.patch(`/api/tasks/${task.body.item.id}`).send({ status: 'done' }).expect(200);
    await agent.post('/api/tasks').send({ title: 'Open task for Sunday', dueDate: '2027-01-03' }).expect(201);

    const first = await runReminderCheck(db, { now: sunday, send, timeZone: 'UTC' });
    expect(first.map((m) => m.kind).sort()).toEqual(['evening', 'morning', 'weekly']);
    const morning = calls.find((c) => c.payload.title === 'Good morning');
    expect(morning?.payload.body).toContain('1 task due');
    const weekly = calls.find((c) => c.payload.url === '/insights?tab=weekly');
    expect(weekly?.payload.body).toContain('1 journal entry');
    expect(weekly?.payload.body).toContain('1 task done');
    expect(weekly?.payload.body).toContain('2026-12-28 to 2027-01-03');

    // A second check the same minute sends nothing again.
    expect(await runReminderCheck(db, { now: sunday, send, timeZone: 'UTC' })).toHaveLength(0);

    // The next day the evening nudge is skipped once that day is closed.
    const { setSetting } = await import('../server/automations.js');
    const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string };
    setSetting(db, user.id, 'dayClose', { date: '2027-01-04', entryId: 'closed-entry', taskId: null });
    const monday = new Date('2027-01-04T09:00:00Z');
    const secondDay = await runReminderCheck(db, { now: monday, send, timeZone: 'UTC' });
    expect(secondDay.map((m) => m.kind)).toEqual(['morning']);
  });
});
