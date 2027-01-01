import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeApp, signedIn } from './helpers.js';
import {
  addDaysKey,
  dateInTz,
  diffDays,
  monthRange,
  todayInTz,
  weekRange,
  zonedDayRangeUtc,
} from '../server/focus.js';
import { openDb, setDb } from '../server/db.js';
import { createApp } from '../server/app.js';

describe('timezone helpers', () => {
  it('maps UTC instants to Europe/Amsterdam local dates (winter and summer)', () => {
    // Winter: UTC+1. 23:30 UTC on 31 Dec is already 1 Jan in Amsterdam.
    expect(dateInTz('2026-12-31T23:30:00Z', 'Europe/Amsterdam')).toBe('2027-01-01');
    expect(dateInTz('2027-01-01T22:59:59Z', 'Europe/Amsterdam')).toBe('2027-01-01');
    expect(dateInTz('2027-01-01T23:00:00Z', 'Europe/Amsterdam')).toBe('2027-01-02');
    // Summer: UTC+2. Local midnight is 22:00 UTC the day before.
    expect(dateInTz('2027-06-30T22:00:00Z', 'Europe/Amsterdam')).toBe('2027-07-01');
    expect(dateInTz('2027-06-30T21:59:59Z', 'Europe/Amsterdam')).toBe('2027-06-30');
  });

  it('computes local day boundaries across DST changes (23h and 25h days)', () => {
    const spring = zonedDayRangeUtc('2027-03-28', 'Europe/Amsterdam');
    expect(spring.start.toISOString()).toBe('2027-03-27T23:00:00.000Z');
    expect(spring.end.toISOString()).toBe('2027-03-28T22:00:00.000Z');
    expect((spring.end.getTime() - spring.start.getTime()) / 3_600_000).toBe(23);

    const autumn = zonedDayRangeUtc('2027-10-31', 'Europe/Amsterdam');
    expect(autumn.start.toISOString()).toBe('2027-10-30T22:00:00.000Z');
    expect(autumn.end.toISOString()).toBe('2027-10-31T23:00:00.000Z');
    expect((autumn.end.getTime() - autumn.start.getTime()) / 3_600_000).toBe(25);

    const normal = zonedDayRangeUtc('2027-01-01', 'Europe/Amsterdam');
    expect(normal.start.toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(normal.end.toISOString()).toBe('2027-01-01T23:00:00.000Z');
  });

  it('computes weeks (Monday start) and months', () => {
    // 1 Jan 2027 is a Friday.
    expect(weekRange('2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(weekRange('2027-01-04')).toEqual({ from: '2027-01-04', to: '2027-01-10' });
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(addDaysKey('2027-12-31', 1)).toBe('2028-01-01');
    expect(diffDays('2027-01-01', '2027-01-08')).toBe(7);
  });
});

describe('focus timer', () => {
  let app: any;
  let agent: any;
  let db: any;
  let userId: string;
  beforeEach(async () => {
    ({ app, db } = await makeApp());
    agent = await signedIn(app);
    userId = (db.prepare('SELECT id FROM users').get() as { id: string }).id;
  });

  it('lists default categories and supports custom categories', async () => {
    const cats = await agent.get('/api/focus/categories');
    expect(cats.status).toBe(200);
    const names = cats.body.items.map((c: any) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Coding', 'Studying', 'Reading', 'Game development', 'Creative work', 'Exercise', 'Personal', 'Other']));
    const coding = cats.body.items.find((c: any) => c.systemKey === 'coding');
    expect(coding).toBeTruthy();

    const created = await agent.post('/api/focus/categories').send({ name: 'Music practice', icon: 'music', color: 'plum', description: 'Piano and guitar' });
    expect(created.status).toBe(201);
    expect(created.body.item).toMatchObject({ name: 'Music practice', icon: 'music', color: 'plum' });
    expect((await agent.post('/api/focus/categories').send({ name: 'music practice' })).status).toBe(409);

    const patched = await agent.patch(`/api/focus/categories/${created.body.item.id}`).send({ color: 'gold', description: 'Updated' });
    expect(patched.body.item).toMatchObject({ color: 'gold', description: 'Updated' });

    // The coding category is required for Hackatime imports.
    expect((await agent.delete(`/api/focus/categories/${coding.id}`)).status).toBe(409);
    expect((await agent.delete(`/api/focus/categories/${created.body.item.id}`)).status).toBe(200);
    expect((await agent.get('/api/focus/categories')).body.items.some((c: any) => c.name === 'Music practice')).toBe(false);
  });

  it('starts, pauses, resumes, finishes and prevents duplicate timers', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const project = (await agent.post('/api/projects').send({ name: 'Garden shed' })).body.item;
    const goal1 = (await agent.post('/api/goals').send({ title: 'Build more' })).body.item;
    const goal2 = (await agent.post('/api/goals').send({ title: 'Learn Rust' })).body.item;

    const started = await agent.post('/api/focus/timer/start').send({
      categoryId: coding.id, title: 'Rails API', projectId: project.id, goalIds: [goal1.id, goal2.id], description: 'Focus block',
    });
    expect(started.status).toBe(201);
    const timer = started.body.timer;
    expect(timer).toMatchObject({ status: 'running', title: 'Rails API', categoryId: coding.id, projectId: project.id });
    expect(timer.goals.map((g: any) => g.id).sort()).toEqual([goal1.id, goal2.id].sort());
    expect(timer.elapsedSeconds).toBeGreaterThanOrEqual(0);

    // No accidental duplicate active timer.
    const dup = await agent.post('/api/focus/timer/start').send({ categoryId: coding.id, title: 'Another' });
    expect(dup.status).toBe(409);
    expect((await agent.get('/api/focus/timer')).body.timer.id).toBe(timer.id);

    // Pretend the timer started 120 seconds ago (timestamp based, not a counter).
    const startedAt = new Date(Date.now() - 120_000).toISOString();
    db.prepare('UPDATE focus_timers SET started_at = ? WHERE id = ?').run(startedAt, timer.id);
    let now = await agent.get('/api/focus/timer');
    expect(now.body.timer.elapsedSeconds).toBeGreaterThanOrEqual(119);
    expect(now.body.timer.elapsedSeconds).toBeLessThanOrEqual(125);

    // Pause: elapsed freezes at the pause instant.
    const paused = await agent.post('/api/focus/timer/pause').send({});
    expect(paused.status).toBe(200);
    expect(paused.body.timer.status).toBe('paused');
    const frozen = paused.body.timer.elapsedSeconds;
    expect(frozen).toBeGreaterThanOrEqual(119);
    // Pretend it has been paused for 30 seconds: elapsed must NOT grow.
    db.prepare('UPDATE focus_timers SET paused_at = ? WHERE id = ?').run(new Date(Date.now() - 30_000).toISOString(), timer.id);
    now = await agent.get('/api/focus/timer');
    expect(now.body.timer.elapsedSeconds).toBeGreaterThanOrEqual(89);
    expect(now.body.timer.elapsedSeconds).toBeLessThanOrEqual(95);

    // Resume: the 30 paused seconds are added to paused_seconds.
    const resumed = await agent.post('/api/focus/timer/resume').send({});
    expect(resumed.body.timer.status).toBe('running');
    expect(resumed.body.timer.pausedSeconds).toBeGreaterThanOrEqual(29);
    expect(resumed.body.timer.pausedSeconds).toBeLessThanOrEqual(31);
    const afterResume = resumed.body.timer.elapsedSeconds;
    expect(afterResume).toBeGreaterThanOrEqual(89);
    expect(afterResume).toBeLessThanOrEqual(96);

    // Edit details while active.
    const updated = await agent.patch('/api/focus/timer').send({ title: 'Rails API (part 2)', description: 'Changed' });
    expect(updated.body.timer.title).toBe('Rails API (part 2)');

    // Finish creates a timer-sourced entry with all relations preserved.
    const finished = await agent.post('/api/focus/timer/finish').send({});
    expect(finished.status).toBe(201);
    expect(finished.body.timer).toBeNull();
    const entry = finished.body.entry;
    expect(entry).toMatchObject({ source: 'timer', title: 'Rails API (part 2)', projectId: project.id, editable: true });
    expect(entry.durationSeconds).toBeGreaterThanOrEqual(90);
    expect(entry.startAt).toBe(startedAt);
    expect(entry.goals.map((g: any) => g.id).sort()).toEqual([goal1.id, goal2.id].sort());

    // Completed sessions can be edited.
    const edited = await agent.patch(`/api/focus/entries/${entry.id}`).send({ title: 'Rails API — edited', durationSeconds: 600, startAt: null, endAt: null, entryDate: '2027-01-02' });
    expect(edited.status).toBe(200);
    expect(edited.body.item).toMatchObject({ title: 'Rails API — edited', durationSeconds: 600, startAt: null, endAt: null, entryDate: '2027-01-02' });
    expect((await agent.get('/api/focus/timer')).body.timer).toBeNull();
  });

  it('discards a timer without creating an entry and supports leave preferences', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');

    await agent.post('/api/focus/timer/start').send({ categoryId: coding.id, title: 'Throwaway' });
    const discarded = await agent.delete('/api/focus/timer');
    expect(discarded.status).toBe(200);
    expect(discarded.body.timer).toBeNull();
    expect((await agent.get('/api/focus/entries')).body.total).toBe(0);

    // Preference "pause" pauses a running timer when leaving.
    await agent.put('/api/settings').send({ focus: { leaveAction: 'pause' } });
    expect((await agent.get('/api/settings')).body.focus.leaveAction).toBe('pause');
    await agent.post('/api/focus/timer/start').send({ categoryId: coding.id, title: 'Leaving soon' });
    db.prepare('UPDATE focus_timers SET started_at = ? WHERE user_id = ?').run(new Date(Date.now() - 60_000).toISOString(), userId);
    const left = await agent.post('/api/focus/timer/leave').send({});
    expect(left.body.action).toBe('paused');
    expect(left.body.timer.status).toBe('paused');
    // Calling leave again is a no-op.
    expect((await agent.post('/api/focus/timer/leave').send({})).body.action).toBe('none');

    // Preference "finish" finishes a running timer when leaving.
    await agent.put('/api/settings').send({ focus: { leaveAction: 'finish' } });
    await agent.post('/api/focus/timer/resume').send({});
    const leftFinish = await agent.post('/api/focus/timer/leave').send({});
    expect(leftFinish.body.action).toBe('finished');
    expect(leftFinish.body.timer).toBeNull();
    const entries = await agent.get('/api/focus/entries');
    expect(entries.body.total).toBe(1);
    expect(entries.body.items[0].source).toBe('timer');

    // Preference "keep" leaves the timer running.
    await agent.put('/api/settings').send({ focus: { leaveAction: 'keep' } });
    await agent.post('/api/focus/timer/start').send({ categoryId: coding.id, title: 'Keep going' });
    expect((await agent.post('/api/focus/timer/leave').send({})).body.action).toBe('none');
    expect((await agent.get('/api/focus/timer')).body.timer.status).toBe('running');
  });

  it('rejects finish on a timer shorter than one second', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    await agent.post('/api/focus/timer/start').send({ categoryId: coding.id });
    db.prepare('UPDATE focus_timers SET started_at = ? WHERE user_id = ?').run(new Date().toISOString(), userId);
    const res = await agent.post('/api/focus/timer/finish').send({});
    expect(res.status).toBe(400);
    expect((await agent.get('/api/focus/timer')).body.timer).not.toBeNull();
  });

  it('keeps an active timer across a server restart', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const started = await agent.post('/api/focus/timer/start').send({ categoryId: coding.id, title: 'Survives restart' });
    expect(started.status).toBe(201);
    const startedAt = new Date(Date.now() - 300_000).toISOString();
    db.prepare('UPDATE focus_timers SET started_at = ? WHERE id = ?').run(startedAt, started.body.timer.id);

    // Simulate a restart: new database connection and new app over the same file.
    const file = db.name;
    db.close();
    const db2 = openDb(file);
    setDb(db2);
    const app2 = createApp(db2, { staticDir: join(mkdtempSync(join(tmpdir(), 'lh-static-')), 'none') });
    const agent2 = request.agent(app2);
    const login = await agent2.post('/api/auth/login').send({ username: 'finn', password: 'a-good-password' });
    expect(login.status).toBe(200);
    const timer = await agent2.get('/api/focus/timer');
    expect(timer.body.timer).toMatchObject({ title: 'Survives restart', status: 'running' });
    expect(timer.body.timer.elapsedSeconds).toBeGreaterThanOrEqual(299);
    const finished = await agent2.post('/api/focus/timer/finish').send({});
    expect(finished.status).toBe(201);
    expect(finished.body.entry.durationSeconds).toBeGreaterThanOrEqual(299);
    db2.close();
  });
});

describe('manual time entries', () => {
  let app: any;
  let agent: any;
  let db: any;
  beforeEach(async () => {
    ({ app, db } = await makeApp());
    agent = await signedIn(app);
  });

  it('creates, validates, edits, tags, filters and deletes manual entries', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const study = cats.find((c: any) => c.name === 'Studying');
    const reading = cats.find((c: any) => c.name === 'Reading');
    const project = (await agent.post('/api/projects').send({ name: 'Dutch course' })).body.item;
    const goal = (await agent.post('/api/goals').send({ title: 'Read 12 books' })).body.item;

    // Start + end timestamps: duration is derived, entry date uses local timezone.
    const timed = await agent.post('/api/focus/entries').send({
      categoryId: study.id, title: 'Grammar chapter', startAt: '2027-01-01T08:00:00Z', endAt: '2027-01-01T09:30:00Z',
      projectId: project.id, goalIds: [goal.id], tags: ['dutch', 'grammar'],
    });
    expect(timed.status).toBe(201);
    expect(timed.body.item).toMatchObject({ durationSeconds: 5400, entryDate: '2027-01-01', source: 'manual', editable: true, title: 'Grammar chapter' });
    expect(timed.body.item.project.name).toBe('Dutch course');
    expect(timed.body.item.goals.map((g: any) => g.title)).toEqual(['Read 12 books']);
    expect(timed.body.item.tags).toEqual(['dutch', 'grammar']);

    // Late UTC evening is the next local day in Amsterdam (UTC+1).
    const late = await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Late reading', startAt: '2027-01-01T23:30:00Z', endAt: '2027-01-02T00:15:00Z' });
    expect(late.body.item.entryDate).toBe('2027-01-02');
    expect(late.body.item.durationSeconds).toBe(2700);

    // Duration-only entry with an explicit date.
    const untimed = await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Commute reading', entryDate: '2027-01-03', durationSeconds: 1800, description: 'On the train' });
    expect(untimed.status).toBe(201);
    expect(untimed.body.item).toMatchObject({ startAt: null, endAt: null, durationSeconds: 1800, entryDate: '2027-01-03' });

    // Validation.
    expect((await agent.post('/api/focus/entries').send({ categoryId: study.id, title: 'Nothing' })).status).toBe(400);
    expect((await agent.post('/api/focus/entries').send({ categoryId: study.id, startAt: '2027-01-01T10:00:00Z', endAt: '2027-01-01T09:00:00Z' })).status).toBe(400);
    expect((await agent.post('/api/focus/entries').send({ categoryId: 'nope', durationSeconds: 60 })).status).toBe(400);
    expect((await agent.post('/api/focus/entries').send({ categoryId: study.id, projectId: 'nope', durationSeconds: 60 })).status).toBe(400);
    expect((await agent.post('/api/focus/entries').send({ categoryId: study.id, durationSeconds: 60, startAt: '2027-01-01T10:00:00Z' })).status).toBe(400);

    // Edit: move category, change goals, remove tags, add times (duration recomputed from times).
    const edited = await agent.patch(`/api/focus/entries/${untimed.body.item.id}`).send({
      categoryId: study.id, title: 'Commute reading → notes', entryDate: '2027-01-03', durationSeconds: 1800,
      projectId: project.id, goalIds: [goal.id], tags: [],
    });
    expect(edited.status).toBe(200);
    expect(edited.body.item).toMatchObject({ categoryId: study.id, projectId: project.id, durationSeconds: 1800 });
    expect(edited.body.item.goals.map((g: any) => g.id)).toEqual([goal.id]);
    expect(edited.body.item.tags).toEqual([]);

    // Filters and totals.
    const all = await agent.get('/api/focus/entries');
    expect(all.body.total).toBe(3);
    expect(all.body.totalSeconds).toBe(5400 + 2700 + 1800);
    expect(all.body.byDay.length).toBe(3);
    const inRange = await agent.get('/api/focus/entries?from=2027-01-02&to=2027-01-03');
    expect(inRange.body.total).toBe(2);
    const byCategory = await agent.get(`/api/focus/entries?categoryId=${reading.id}`);
    expect(byCategory.body.total).toBe(1);
    const byGoal = await agent.get(`/api/focus/entries?goalId=${goal.id}`);
    expect(byGoal.body.total).toBe(2);
    const byProject = await agent.get(`/api/focus/entries?projectId=${project.id}`);
    expect(byProject.body.total).toBe(2);
    const search = await agent.get('/api/focus/entries?q=grammar');
    expect(search.body.total).toBe(1);
    const bySource = await agent.get('/api/focus/entries?source=manual');
    expect(bySource.body.total).toBe(3);

    // Deleting a used category is blocked; deleting an entry works.
    expect((await agent.delete(`/api/focus/categories/${study.id}`)).status).toBe(409);
    expect((await agent.delete(`/api/focus/entries/${timed.body.item.id}`)).status).toBe(200);
    expect((await agent.get(`/api/focus/entries?q=grammar`)).body.total).toBe(0);
    expect((await agent.delete('/api/focus/entries/nope')).status).toBe(404);
  });

  it('keeps imported Hackatime entries read-only', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const user = (db.prepare('SELECT id FROM users').get() as { id: string }).id;
    db.prepare(
      `INSERT INTO time_entries (id, user_id, title, category_id, entry_date, start_at, end_at, duration_seconds, source, description, project_id, hackatime_project, source_key, created_at, updated_at)
       VALUES ('ht-1', ?, 'Coding (Hackatime)', ?, '2027-01-01', NULL, NULL, 3600, 'hackatime', '', NULL, NULL, 'hackatime:day:2027-01-01', ?, ?)`,
    ).run(user, coding.id, new Date().toISOString(), new Date().toISOString());

    const list = await agent.get('/api/focus/entries');
    expect(list.body.items[0]).toMatchObject({ id: 'ht-1', source: 'hackatime', editable: false, durationSeconds: 3600, startAt: null, endAt: null });
    const patch = await agent.patch('/api/focus/entries/ht-1').send({ title: 'Hijack', durationSeconds: 1 });
    expect(patch.status).toBe(403);
    expect(patch.body.error).toContain('Hackatime');
    expect((await agent.delete('/api/focus/entries/ht-1')).status).toBe(403);
    expect((await agent.get('/api/focus/entries')).body.items[0].title).toBe('Coding (Hackatime)');
  });
});

describe('analytics, overview and module integration', () => {
  let app: any;
  let agent: any;
  let db: any;
  beforeEach(async () => {
    ({ app, db } = await makeApp());
    agent = await signedIn(app);
  });

  it('computes daily, weekly and monthly statistics from real entries only', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const byName = (n: string) => cats.find((c: any) => c.name === n);
    const project = (await agent.post('/api/projects').send({ name: 'Crops and Crafts' })).body.item;
    const otherProject = (await agent.post('/api/projects').send({ name: 'Other project' })).body.item;
    const goal = (await agent.post('/api/goals').send({ title: 'Ship the game' })).body.item;

    const mk = (body: any) => agent.post('/api/focus/entries').send(body);
    // Two days in the week of 28 Dec 2026 – 3 Jan 2027, and an earlier week.
    await mk({ categoryId: byName('Coding').id, title: 'Game code', startAt: '2026-12-28T09:00:00Z', endAt: '2026-12-28T10:00:00Z', projectId: project.id, goalIds: [goal.id] }); // 3600 (local 10:00-11:00)
    await mk({ categoryId: byName('Studying').id, title: 'Math', startAt: '2026-12-28T11:00:00Z', endAt: '2026-12-28T11:30:00Z', projectId: otherProject.id }); // 1800
    await mk({ categoryId: byName('Coding').id, title: 'More game code', entryDate: '2026-12-30', durationSeconds: 7200, projectId: project.id, goalIds: [goal.id] }); // aggregated manual
    await mk({ categoryId: byName('Reading').id, title: 'Book', entryDate: '2026-12-30', durationSeconds: 900 });
    await mk({ categoryId: byName('Coding').id, title: 'Previous week', entryDate: '2026-12-23', durationSeconds: 1800, projectId: project.id });

    // Daily view (use local dates in Amsterdam; 28 Dec 09:00Z is 28 Dec locally).
    const day = await agent.get('/api/focus/analytics?view=daily&date=2026-12-28');
    expect(day.status).toBe(200);
    expect(day.body.from).toBe('2026-12-28');
    expect(day.body.to).toBe('2026-12-28');
    expect(day.body.totals).toMatchObject({ seconds: 5400, codingSeconds: 3600, nonCodingSeconds: 1800, entryCount: 2, activeDays: 1 });
    expect(day.body.totals.sources).toEqual({ manual: 5400, timer: 0, hackatime: 0 });
    expect(day.body.byCategory.map((c: any) => [c.name, c.seconds])).toEqual([['Coding', 3600], ['Studying', 1800]]);
    expect(day.body.byProject.map((p: any) => [p.name, p.seconds])).toEqual([['Crops and Crafts', 3600], ['Other project', 1800]]);
    // Timeline only contains entries with real timestamps (the aggregated ones are not invented into timed sessions).
    expect(day.body.timeline.length).toBe(2);
    expect(day.body.timeline.every((e: any) => e.startAt)).toBe(true);
    expect(day.body.previous).toMatchObject({ from: '2026-12-27', to: '2026-12-27', seconds: 0 });

    // Week view: Mon 28 Dec 2026 – Sun 3 Jan 2027.
    const week = await agent.get('/api/focus/analytics?view=week&date=2026-12-31');
    expect(week.body.from).toBe('2026-12-28');
    expect(week.body.to).toBe('2027-01-03');
    expect(week.body.days).toBe(7);
    expect(week.body.totals).toMatchObject({ seconds: 3600 + 1800 + 7200 + 900, codingSeconds: 3600 + 7200, nonCodingSeconds: 2700 });
    expect(week.body.totals.averagePerDaySeconds).toBe(Math.round(13500 / 7));
    expect(week.body.byDay.length).toBe(7);
    expect(week.body.byDay.find((d: any) => d.date === '2026-12-30')).toMatchObject({ seconds: 8100, codingSeconds: 7200 });
    expect(week.body.previous).toMatchObject({ from: '2026-12-21', to: '2026-12-27', seconds: 1800, codingSeconds: 1800 });
    const projectRow = week.body.byProject.find((p: any) => p.projectId === project.id);
    expect(projectRow.seconds).toBe(10800);
    expect(projectRow.entryCount).toBe(2);

    // The frontend uses view=weekly / view=monthly; both spellings must work.
    const weekAlias = await agent.get('/api/focus/analytics?view=weekly&date=2026-12-31');
    expect(weekAlias.body).toMatchObject({ from: '2026-12-28', to: '2027-01-03' });
    expect(weekAlias.body.totals.seconds).toBe(3600 + 1800 + 7200 + 900);

    // Month view: December 2026 is compared with the previous 31 days.
    const month = await agent.get('/api/focus/analytics?view=monthly&month=2026-12');
    expect(month.body.from).toBe('2026-12-01');
    expect(month.body.to).toBe('2026-12-31');
    expect(month.body.totals.seconds).toBe(3600 + 1800 + 7200 + 900 + 1800);
    // Previous period = the same number of days (31) directly before the range.
    expect(month.body.previous.from).toBe('2026-10-31');
    expect(month.body.previous.to).toBe('2026-11-30');

    // Custom historical range and empty ranges are explicit.
    const custom = await agent.get('/api/focus/analytics?from=2026-12-24&to=2026-12-29');
    expect(custom.body.totals.seconds).toBe(5400);
    const empty = await agent.get('/api/focus/analytics?from=2025-01-01&to=2025-01-07');
    expect(empty.body.hasData).toBe(false);
    expect(empty.body.totals.seconds).toBe(0);
    expect(empty.body.byCategory).toEqual([]);
    expect((await agent.get('/api/focus/analytics?from=bad&to=2027-01-01')).status).toBe(400);

    // Project and goal time views.
    const ptime = await agent.get(`/api/focus/projects/${project.id}/time`);
    expect(ptime.status).toBe(200);
    expect(ptime.body).toMatchObject({ totalSeconds: 12600, weekSeconds: 10800, combinedTotalSeconds: 12600, hackatimeTotalSeconds: 0 });
    expect(ptime.body.byCategory.map((c: any) => c.name)).toEqual(['Coding']);
    expect(ptime.body.daily.length).toBe(28);
    const gtime = await agent.get(`/api/focus/goals/${goal.id}/time`);
    expect(gtime.status).toBe(200);
    expect(gtime.body).toMatchObject({ totalSeconds: 10800, weekSeconds: 10800 });
    expect(gtime.body.recent.length).toBe(2);
    expect((await agent.get('/api/focus/projects/nope/time')).status).toBe(404);
  });

  it('builds the overview for dashboard widgets from the user timezone', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const reading = cats.find((c: any) => c.name === 'Reading');
    const project = (await agent.post('/api/projects').send({ name: 'LittleHome' })).body.item;
    const today = todayInTz();
    const week = weekRange(today);
    await agent.post('/api/focus/entries').send({ categoryId: coding.id, title: 'Feature work', entryDate: today, durationSeconds: 3600, projectId: project.id });
    await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Reading', entryDate: today, durationSeconds: 1200 });
    await agent.post('/api/focus/entries').send({ categoryId: coding.id, title: 'Earlier this week', entryDate: week.from, durationSeconds: 600 });

    const ov = await agent.get('/api/focus/overview');
    expect(ov.status).toBe(200);
    expect(ov.body.date).toBe(today);
    expect(ov.body.timezone).toBe('Europe/Amsterdam');
    // "Earlier this week" is dated week.from, which can be today when today is a Monday.
    const earlierToday = week.from === today;
    expect(ov.body.today).toMatchObject({ seconds: earlierToday ? 5400 : 4800, codingSeconds: earlierToday ? 4200 : 3600, nonCodingSeconds: 1200 });
    expect(ov.body.week.seconds).toBe(3600 + 1200 + 600);
    expect(ov.body.week.codingSeconds).toBe(3600 + 600);
    expect(ov.body.weekDays.length).toBe(7);
    expect(ov.body.weekDays.some((d: any) => d.date === today && (d.seconds === 4800 || d.seconds === 5400))).toBe(true);
    expect(ov.body.todayByCategory.map((c: any) => c.name).sort()).toEqual(['Coding', 'Reading']);
    expect(ov.body.recent.map((e: any) => e.title)).toEqual(expect.arrayContaining(['Feature work', 'Reading']));
    expect(ov.body.topProjects[0]).toMatchObject({ projectId: project.id, name: 'LittleHome', trackedSeconds: 3600 });
    expect(ov.body.hackatime.status.connected).toBe(false);
  });

  it('supports the new dashboard widgets through the existing layout API', async () => {
    const types = [
      'active_focus_session', 'today_tracked_time', 'today_coding_time', 'weekly_tracked_time', 'weekly_coding_time',
      'time_by_category', 'recent_time_activity', 'top_time_projects', 'weekly_time_chart',
    ];
    const items = types.map((type, i) => ({ type, size: i % 2 ? 'md' : 'sm', title: '', config: {} }));
    const put = await agent.put('/api/dashboard').send({ items });
    expect(put.status).toBe(200);
    expect(put.body.items.map((w: any) => w.type)).toEqual(types);
    expect((await agent.put('/api/dashboard').send({ items: [{ type: 'time_by_magic' }] })).status).toBe(400);
    const got = await agent.get('/api/dashboard');
    expect(got.body.items.length).toBe(types.length);
  });

  it('integrates with search, relations and stats', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const entry = (await agent.post('/api/focus/entries').send({ categoryId: coding.id, title: 'Sourdough bakery website', durationSeconds: 2400, entryDate: todayInTz() })).body.item;

    const search = await agent.get('/api/search?q=sourdough');
    expect(search.body.results.some((r: any) => r.type === 'time' && r.id === entry.id)).toBe(true);

    const note = (await agent.post('/api/notes').send({ title: 'Bakery notes', content: 'Notes' })).body.item;
    const linked = await agent.post('/api/links').send({ sourceType: 'note', sourceId: note.id, targetType: 'time', targetId: entry.id });
    expect(linked.status).toBe(201);
    expect((await agent.get(`/api/links?type=note&id=${note.id}`)).body.links.some((l: any) => l.item.type === 'time' && l.item.title === 'Sourdough bakery website')).toBe(true);
    const picker = await agent.get('/api/links/picker?type=time&q=sourdough');
    expect(picker.body.items.length).toBe(1);

    const stats = await agent.get('/api/stats/overview');
    expect(stats.status).toBe(200);
    expect(stats.body.time).toMatchObject({ todaySeconds: 2400, weekSeconds: 2400, monthSeconds: 2400 });
    expect(typeof stats.body.time.trackedDays).toBe('number');
  });

  it('exports time data without any Hackatime credentials', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const coding = cats.find((c: any) => c.systemKey === 'coding');
    const user = (db.prepare('SELECT id FROM users').get() as { id: string }).id;
    db.prepare(
      `INSERT INTO hackatime_accounts (user_id, access_token, token_scope, account_label, connected_at, updated_at) VALUES (?, 'super-secret-token', 'profile read', 'tester', ?, ?)`,
    ).run(user, new Date().toISOString(), new Date().toISOString());
    await agent.post('/api/focus/entries').send({ categoryId: coding.id, title: 'Exported entry', durationSeconds: 120, entryDate: '2027-01-01' });

    const exp = await agent.get('/api/export');
    expect(exp.status).toBe(200);
    expect(JSON.stringify(exp.body)).not.toContain('super-secret-token');
    expect(exp.body.data.hackatime_accounts).toBeUndefined();
    expect(exp.body.data.time_categories.length).toBeGreaterThanOrEqual(8);
    expect(exp.body.data.time_entries.length).toBe(1);
    expect(exp.body.data.time_entries[0].title).toBe('Exported entry');

    // Importing the export back in replace mode restores time categories and entries.
    const imported = await agent.post('/api/import').send({ mode: 'replace', data: exp.body.data });
    expect(imported.status).toBe(200);
    expect((await agent.get('/api/focus/entries')).body.items[0].title).toBe('Exported entry');
    // Settings survive and the Hackatime token row was not touched by import/export.
    expect((await agent.get('/api/settings')).body.focus.leaveAction).toBe('keep');
  });
});
