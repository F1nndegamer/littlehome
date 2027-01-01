import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { makeApp, signedIn, PNG_1x1 } from './helpers.js';

type Agent = ReturnType<typeof request.agent>;

describe('authentication', () => {
  let app: Express;
  beforeEach(async () => { app = (await makeApp()).app; });

  it('requires setup first, then protects the API', async () => {
    const me = await request(app).get('/api/auth/me');
    expect(me.body).toMatchObject({ authenticated: false, needsSetup: true });
    expect((await request(app).get('/api/goals')).status).toBe(401);
    expect((await request(app).post('/api/auth/setup').send({ username: 'finn', password: 'short' })).status).toBe(400);
    const agent = request.agent(app);
    const setup = await agent.post('/api/auth/setup').send({ username: 'Finn', password: 'a-good-password', displayName: 'Finn' });
    expect(setup.status).toBe(201);
    expect((await request(app).post('/api/auth/setup').send({ username: 'x', password: 'another-password' })).status).toBe(403);
    expect((await request(app).post('/api/auth/login').send({ username: 'finn', password: 'wrong-password' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ username: 'finn', password: 'a-good-password' })).status).toBe(200);
    expect((await agent.get('/api/auth/me')).body).toMatchObject({ authenticated: true, user: { displayName: 'Finn' } });
    await agent.post('/api/auth/logout');
    expect((await agent.get('/api/goals')).status).toBe(401);
  });

  it('changes password and invalidates old session', async () => {
    const agent = await signedIn(app);
    const other = request.agent(app);
    await other.post('/api/auth/login').send({ username: 'finn', password: 'a-good-password' });
    expect((await other.get('/api/goals')).status).toBe(200);
    expect((await agent.post('/api/auth/password').send({ current: 'wrong', next: 'new-password-123' })).status).toBe(400);
    expect((await agent.post('/api/auth/password').send({ current: 'a-good-password', next: 'new-password-123' })).status).toBe(200);
    expect((await other.get('/api/goals')).status).toBe(401);
    expect((await agent.get('/api/goals')).status).toBe(200);
  });
});

describe('ChatGPT memory import', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('lists a prompt for every section and imports only after approval', async () => {
    const sections = await agent.get('/api/chatgpt-import/sections');
    const ids = sections.body.items.map((s: any) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['journal', 'goals', 'resolutions', 'projects', 'tasks', 'habits', 'notes', 'books', 'people', 'memories', 'achievements', 'wishlist']));
    for (const s of sections.body.items) expect(s.prompt).toContain('Do not guess');

    const reply = 'Here is what I know:\n```json\n{"items":[{"title":"Camping trip","date":"2026-07-04","content":"Camped by the lake.","mood":4},{"title":"  "}]}\n```';
    const parsed = await agent.post('/api/chatgpt-import/parse').send({ section: 'journal', text: reply });
    expect(parsed.status).toBe(200);
    expect(parsed.body.items).toHaveLength(1);
    expect(parsed.body.items[0]).toMatchObject({ title: 'Camping trip', date: '2026-07-04', mood: 4 });
    expect(parsed.body.skipped).toBe(1);
    // Parsing alone does not save anything.
    expect((await agent.get('/api/journal/entries')).body.total).toBe(0);

    const commit = await agent.post('/api/chatgpt-import/commit').send({ section: 'journal', items: parsed.body.items });
    expect(commit.status).toBe(201);
    expect(commit.body).toMatchObject({ created: 1, duplicates: 0 });
    const entries = await agent.get('/api/journal/entries');
    expect(entries.body.total).toBe(1);
    expect(entries.body.items[0].title).toBe('Camping trip');

    // The same item again is skipped as a duplicate.
    const again = await agent.post('/api/chatgpt-import/commit').send({ section: 'journal', items: parsed.body.items });
    expect(again.body).toMatchObject({ created: 0, duplicates: 1 });

    // The saved title is added to the prompt so ChatGPT does not repeat it.
    const refreshed = await agent.get('/api/chatgpt-import/sections');
    const journalPrompt = refreshed.body.items.find((s: any) => s.id === 'journal').prompt;
    expect(journalPrompt).toContain('Already saved in my LittleHome');
    expect(journalPrompt).toContain('- Camping trip');
    const goalsPrompt = refreshed.body.items.find((s: any) => s.id === 'goals').prompt;
    expect(goalsPrompt).not.toContain('Camping trip');
  });

  it('imports goals, resolutions, people, books and wishlist items with clean fields', async () => {
    const res = await agent.post('/api/chatgpt-import/commit').send({
      section: 'resolutions',
      items: [{ title: 'Read more', year: 2026, description: 'One book a month' }, { title: 'No year' }],
    });
    expect(res.body.created).toBe(2);
    const list = await agent.get('/api/goals?type=resolution&year=2026');
    expect(list.body.items.some((g: any) => g.title === 'Read more')).toBe(true);

    const people = await agent.post('/api/chatgpt-import/commit').send({
      section: 'people',
      items: [{ name: 'Mara', relationship: 'Friend', extra: 'ignored', contact: { evil: 'x' } }],
    });
    expect(people.body.created).toBe(1);
    const p = (await agent.get('/api/people')).body.items[0];
    expect(p).toMatchObject({ name: 'Mara', relationship: 'Friend' });
    expect(p.contact).toEqual({});

    await agent.post('/api/chatgpt-import/commit').send({ section: 'books', items: [{ title: 'Walden', author: 'Thoreau', status: 'reading', rating: 9 }] });
    const book = (await agent.get('/api/books')).body.items[0];
    expect(book).toMatchObject({ title: 'Walden', author: 'Thoreau', status: 'reading' });
    expect(book.rating).toBeNull();

    await agent.post('/api/chatgpt-import/commit').send({ section: 'wishlist', items: [{ name: 'Tent', kind: 'product', price: 120, priority: 'high' }] });
    expect((await agent.get('/api/wishlist')).body.items[0]).toMatchObject({ name: 'Tent', price: 120, priority: 'high' });
  });
});

describe('journal', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('creates, autosaves (PATCH), searches, archives and deletes entries', async () => {
    const create = await agent.post('/api/journal/entries').send({ title: 'First day', contentHtml: '<p>Hello <strong>forest</strong></p><script>alert(1)</script>', tags: ['life'], entryDate: '2026-03-01' });
    expect(create.status).toBe(201);
    const entry = create.body.item;
    expect(entry.contentHtml).not.toContain('script');
    expect(entry.tags).toEqual(['life']);
    expect(entry.isDraft).toBe(false);

    const draft = await agent.post('/api/journal/entries').send({ title: 'Notes', contentHtml: '<p>draft body</p>', isDraft: true });
    expect(draft.body.item.isDraft).toBe(true);

    const patched = await agent.patch(`/api/journal/entries/${entry.id}`).send({ contentHtml: '<p>Updated <em>text</em></p>', mood: 4 });
    expect(patched.body.item.contentHtml).toContain('Updated');
    expect(patched.body.item.mood).toBe(4);
    expect(patched.body.item.id).toBe(entry.id);

    const drafts = await agent.get('/api/journal/entries?status=draft');
    expect(drafts.body.total).toBe(1);
    const search = await agent.get('/api/journal/entries?q=updated');
    expect(search.body.total).toBe(1);
    const byTag = await agent.get('/api/journal/entries?tag=life');
    expect(byTag.body.total).toBe(1);

    await agent.post(`/api/journal/entries/${entry.id}/archive`).send({ archived: true });
    expect((await agent.get('/api/journal/entries?status=all')).body.total).toBe(1);
    expect((await agent.get('/api/journal/entries?status=archived')).body.total).toBe(1);
    expect((await agent.delete(`/api/journal/entries/${draft.body.item.id}`)).status).toBe(200);
    expect((await agent.get(`/api/journal/entries/${draft.body.item.id}`)).status).toBe(404);
  });

  it('guided check-in turns answers into an entry and skips empty ones', async () => {
    const empty = await agent.post('/api/journal/guided').send({ answers: [{ prompt: 'Q', answer: '   ' }] });
    expect(empty.status).toBe(400);
    const res = await agent.post('/api/journal/guided').send({
      entryDate: '2026-04-02', mood: 5,
      answers: [{ prompt: 'What happened today?', answer: 'Walked in the woods.' }, { prompt: 'Skipped', answer: '' }],
    });
    expect(res.status).toBe(201);
    expect(res.body.item.mode).toBe('guided');
    expect(res.body.item.contentHtml).toContain('What happened today?');
    expect(res.body.item.contentHtml).not.toContain('Skipped');
    expect(res.body.item.mood).toBe(5);
  });

  it('lists built-in prompts and allows custom ones', async () => {
    const prompts = await agent.get('/api/journal/prompts');
    expect(prompts.body.items.length).toBeGreaterThanOrEqual(8);
    const custom = await agent.post('/api/journal/prompts').send({ text: 'What made me smile?', category: 'daily' });
    expect(custom.status).toBe(201);
    await agent.delete(`/api/journal/prompts/${custom.body.item.id}`);
    expect((await agent.get('/api/journal/prompts')).body.items.some((p: any) => p.text === 'What made me smile?')).toBe(false);
  });
});

describe('goals, milestones, resolutions and automation', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('derives progress from milestones, auto-completes and awards an achievement', async () => {
    const created = await agent.post('/api/goals').send({ title: 'Read 12 books', milestones: [{ title: 'Book 1' }, { title: 'Book 2' }] });
    expect(created.status).toBe(201);
    const goal = created.body.item;
    expect(goal.progress).toBe(0);
    expect(goal.progressMode).toBe('milestones');

    const first = await agent.patch(`/api/goals/${goal.id}/milestones/${goal.milestones[0].id}`).send({ completed: true });
    expect(first.body.item.progress).toBe(50);
    expect(first.body.item.status).toBe('active');
    const second = await agent.patch(`/api/goals/${goal.id}/milestones/${goal.milestones[1].id}`).send({ completed: true });
    expect(second.body.item.progress).toBe(100);
    expect(second.body.item.status).toBe('completed');

    const achievements = await agent.get('/api/achievements');
    expect(achievements.body.items.length).toBe(1);
    expect(achievements.body.items[0].source).toBe('auto');
    expect(achievements.body.items[0].title).toContain('Read 12 books');

    // Reopening and completing again must not create a duplicate achievement.
    await agent.post(`/api/goals/${goal.id}/reopen`).send({});
    await agent.post(`/api/goals/${goal.id}/complete`).send({});
    expect((await agent.get('/api/achievements')).body.items.length).toBe(1);
  });

  it('respects the automation switch', async () => {
    const settings = await agent.get('/api/settings');
    const auto = settings.body.automation;
    await agent.put('/api/settings').send({ automation: { ...auto, autoAchievements: false } });
    const goal = await agent.post('/api/goals').send({ title: 'Quiet goal', progress: 90, progressMode: 'manual' });
    // Auto-complete still works (default on) but no achievement is created.
    await agent.patch(`/api/goals/${goal.body.item.id}`).send({ progressMode: 'manual', progress: 100 });
    expect((await agent.get('/api/achievements')).body.items.length).toBe(0);
  });

  it('derives goal progress from linked tasks', async () => {
    const goal = await agent.post('/api/goals').send({ title: 'Ship site', progressMode: 'tasks' });
    const t1 = await agent.post('/api/tasks').send({ title: 'Design', links: [{ type: 'goal', id: goal.body.item.id }] });
    await agent.post('/api/tasks').send({ title: 'Build', links: [{ type: 'goal', id: goal.body.item.id }] });
    expect((await agent.get(`/api/goals/${goal.body.item.id}`)).body.item.progress).toBe(0);
    await agent.patch(`/api/tasks/${t1.body.item.id}`).send({ status: 'done' });
    expect((await agent.get(`/api/goals/${goal.body.item.id}`)).body.item.progress).toBe(50);
  });

  it('supports resolutions across years, carry-over and reviews', async () => {
    const y1 = await agent.post('/api/goals').send({ title: 'Run a 10k', type: 'resolution', resolutionYear: 2026, milestones: [{ title: 'Run 5k' }] });
    const done = await agent.post('/api/goals').send({ title: 'Done resolution', type: 'resolution', resolutionYear: 2026 });
    await agent.post(`/api/goals/${done.body.item.id}/complete`).send({});
    const yearList = await agent.get('/api/resolutions');
    expect(yearList.body.items[0]).toMatchObject({ year: 2026, total: 2, completed: 1 });

    const carry = await agent.post('/api/resolutions/carry-over').send({ fromYear: 2026, toYear: 2027 });
    expect(carry.status).toBe(201);
    expect(carry.body.created).toBe(1);
    const y2027 = await agent.get('/api/goals?type=resolution&year=2027');
    expect(y2027.body.items.length).toBe(1);
    expect(y2027.body.items[0].title).toBe('Run a 10k');
    expect(y2027.body.items[0].progress).toBe(0);
    expect(y2027.body.items[0].milestones.length).toBe(1);
    expect(y2027.body.items[0].milestones[0].completed).toBe(false);
    const old = await agent.get(`/api/goals/${y1.body.item.id}`);
    expect(old.body.item.carriedToYear).toBe(2027);
    // Second carry-over does nothing because the goal is already carried.
    const again = await agent.post('/api/resolutions/carry-over').send({ fromYear: 2026, toYear: 2027 });
    expect(again.status).toBe(400);

    await agent.put('/api/resolutions/review').send({ year: 2026, reflection: 'A steady year.' });
    expect((await agent.get('/api/resolutions/review?year=2026')).body.reflection).toBe('A steady year.');
  });
});

describe('projects & tasks', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('tracks project progress through tasks and subtasks', async () => {
    const project = await agent.post('/api/projects').send({ name: 'Garden shed', color: 'moss' });
    expect(project.status).toBe(201);
    const pid = project.body.item.id;
    const task = await agent.post('/api/tasks').send({ title: 'Buy wood', projectId: pid, priority: 'high', dueDate: '2026-05-01', subtasks: [{ title: 'Measure' }, { title: 'Order' }] });
    expect(task.body.item.subtasks.length).toBe(2);
    expect((await agent.get(`/api/projects/${pid}`)).body.item.taskCounts).toMatchObject({ total: 1, done: 0, progress: 0 });
    const doneTask = await agent.patch(`/api/tasks/${task.body.item.id}`).send({ status: 'done', subtasks: [{ title: 'Measure', completed: true }] });
    expect(doneTask.body.item.completedAt).toBeTruthy();
    expect((await agent.get(`/api/projects/${pid}`)).body.item.taskCounts).toMatchObject({ total: 1, done: 1, progress: 100 });
    expect((await agent.get('/api/tasks?projectId=' + pid)).body.items.length).toBe(1);
    expect((await agent.get('/api/tasks?q=buy')).body.items.length).toBe(1);

    await agent.post(`/api/projects/${pid}/archive`).send({ archived: true });
    expect((await agent.get('/api/projects')).body.items.length).toBe(0);
    expect((await agent.get('/api/projects?archived=only')).body.items.length).toBe(1);

    await agent.delete(`/api/projects/${pid}`);
    const orphan = await agent.get(`/api/tasks/${task.body.item.id}`);
    expect(orphan.status).toBe(200);
    expect(orphan.body.item.projectId).toBeNull();
  });

  it('awards an achievement when a project is finished', async () => {
    const p = await agent.post('/api/projects').send({ name: 'Finish album' });
    await agent.patch(`/api/projects/${p.body.item.id}`).send({ status: 'completed' });
    const achievements = await agent.get('/api/achievements');
    expect(achievements.body.items.some((a: any) => a.title.includes('Finish album'))).toBe(true);
  });
});

describe('habits', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('tracks daily habits with forgiving streaks and exact logs', async () => {
    const h = (await agent.post('/api/habits').send({ name: 'Stretch', frequency: 'daily' })).body.item;
    const today = new Date();
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    const twoAgo = new Date(today); twoAgo.setDate(twoAgo.getDate() - 2);

    // Log the two previous days; today is still open and must not break the streak.
    await agent.put(`/api/habits/${h.id}/logs`).send({ date: key(yesterday), count: 1 });
    await agent.put(`/api/habits/${h.id}/logs`).send({ date: key(twoAgo), count: 1 });
    let item = (await agent.get(`/api/habits/${h.id}`)).body.item;
    expect(item.stats.currentStreak).toBe(2);
    expect(item.stats.todayMet).toBe(false);

    // Toggle today on, then off.
    item = (await agent.post(`/api/habits/${h.id}/toggle`).send({ date: key(today) })).body.item;
    expect(item.stats.todayMet).toBe(true);
    expect(item.stats.currentStreak).toBe(3);
    expect(item.stats.bestStreak).toBe(3);
    item = (await agent.post(`/api/habits/${h.id}/toggle`).send({ date: key(today) })).body.item;
    expect(item.stats.todayMet).toBe(false);
    expect(item.stats.currentStreak).toBe(2);
    expect(item.stats.calendar.length).toBe(371);
    void app;
  });

  it('supports weekly targets and custom weekdays', async () => {
    const weekly = (await agent.post('/api/habits').send({ name: 'Run', frequency: 'weekly', targetPerPeriod: 3 })).body.item;
    const today = new Date();
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayStr = key(today);
    await agent.put(`/api/habits/${weekly.id}/logs`).send({ date: todayStr, count: 2 });
    let item = (await agent.get(`/api/habits/${weekly.id}`)).body.item;
    expect(item.stats.todayMet).toBe(true);
    expect(item.stats.currentStreak).toBe(0);
    await agent.put(`/api/habits/${weekly.id}/logs`).send({ date: todayStr, count: 0 });
    expect((await agent.get(`/api/habits/${weekly.id}`)).body.item.logs.length).toBe(0);

    const custom = await agent.post('/api/habits').send({ name: 'Gym', frequency: 'custom', weekdays: [1, 3, 5], targetPerPeriod: 2 });
    expect(custom.status).toBe(201);
    expect(custom.body.item.weekdays).toEqual([1, 3, 5]);
  });
});

describe('notes, reading, people, memories, achievements, wishlist', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('interconnects notes with wiki links, backlinks and shared tags', async () => {
    const garden = (await agent.post('/api/notes').send({ title: 'Garden', content: 'Tomatoes and beans.', tags: ['plants'], category: 'how-to' })).body.item;
    const plan = (await agent.post('/api/notes').send({ title: 'Spring plan', content: 'See [[Garden]] and [[Missing note]].', tags: ['plants'] })).body.item;
    const detail = (await agent.get(`/api/notes/${plan.id}`)).body.item;
    expect(detail.outgoing.map((n: any) => n.title)).toEqual(['Garden']);
    const gardenDetail = (await agent.get(`/api/notes/${garden.id}`)).body.item;
    expect(gardenDetail.backlinks.map((n: any) => n.title)).toEqual(['Spring plan']);
    expect(gardenDetail.related.map((n: any) => n.title)).toEqual(['Spring plan']);
    expect((await agent.get('/api/notes?q=tomatoes')).body.total).toBe(1);
    expect((await agent.get('/api/notes?category=how-to')).body.total).toBe(1);
    await agent.patch(`/api/notes/${garden.id}`).send({ pinned: true });
    expect((await agent.get('/api/notes')).body.items[0].id).toBe(garden.id);
  });

  it('tracks books with notes and quotes', async () => {
    const book = await agent.post('/api/books').send({ title: 'Walden' });
    expect(book.status).toBe(201);
    expect(book.body.item.author).toBe('');
    await agent.patch(`/api/books/${book.body.item.id}`).send({ status: 'reading', totalPages: 300, currentPage: 150, rating: 4 });
    let item = (await agent.get(`/api/books/${book.body.item.id}`)).body.item;
    expect(item.progress).toBe(50);
    expect(item.startedAt).toBeTruthy();
    await agent.post(`/api/books/${book.body.item.id}/notes`).send({ kind: 'quote', content: 'Simplicity, simplicity, simplicity!', page: 91 });
    item = (await agent.get(`/api/books/${book.body.item.id}`)).body.item;
    expect(item.notes.length).toBe(1);
    await agent.patch(`/api/books/${book.body.item.id}`).send({ status: 'finished' });
    item = (await agent.get(`/api/books/${book.body.item.id}`)).body.item;
    expect(item.progress).toBe(100);
    expect(item.finishedAt).toBeTruthy();
    expect((await agent.get('/api/books?status=finished')).body.total).toBe(1);
  });

  it('manages people with dates and links to memories and journal entries', async () => {
    const person = (await agent.post('/api/people').send({ name: 'Mara', relationship: 'Friend', contact: { email: 'mara@example.com' }, tags: ['friends'] })).body.item;
    const d = await agent.post(`/api/people/${person.id}/dates`).send({ label: 'Birthday', date: '2007-06-15', recurring: true });
    expect(d.body.dates.length).toBe(1);

    const memory = (await agent.post('/api/memories').send({ title: 'Lake day', date: '2026-07-04', location: 'Lake', links: [{ type: 'person', id: person.id }] })).body.item;
    const entry = (await agent.post('/api/journal/entries').send({ title: 'Lake swim', contentHtml: '<p>Cold water</p>', links: [{ type: 'memory', id: memory.id }] })).body.item;

    const memoryDetail = (await agent.get(`/api/memories/${memory.id}`)).body.item;
    expect(memoryDetail.people.map((p: any) => p.name)).toEqual(['Mara']);
    const personDetail = (await agent.get(`/api/people/${person.id}`)).body.item;
    expect(personDetail.links.some((l: any) => l.item.type === 'memory')).toBe(true);
    expect(personDetail.links.some((l: any) => l.item.type === 'journal')).toBe(true);
    const journalDetail = (await agent.get(`/api/journal/entries/${entry.id}`)).body.item;
    expect(journalDetail.links[0].item.title).toBe('Lake day');
    expect((await agent.get(`/api/memories?personId=${person.id}`)).body.total).toBe(1);
    expect((await agent.get('/api/memories?q=lake')).body.total).toBe(1);
  });

  it('manages achievements and wishlist', async () => {
    const ach = await agent.post('/api/achievements').send({ title: 'First solo hike', category: 'Outdoors', icon: 'mountain' });
    expect(ach.status).toBe(201);
    expect((await agent.get('/api/achievements?category=Outdoors')).body.total).toBe(1);

    const wish = (await agent.post('/api/wishlist').send({ name: 'Wood chisel set', price: 45.5, priority: 'high', kind: 'product' })).body.item;
    await agent.patch(`/api/wishlist/${wish.id}`).send({ status: 'acquired' });
    const updated = (await agent.get(`/api/wishlist/${wish.id}`)).body.item;
    expect(updated.status).toBe('acquired');
    expect(updated.purchasedAt).toBeTruthy();
    const exp = await agent.post('/api/wishlist').send({ name: 'Hot air balloon ride', kind: 'experience' });
    expect(exp.body.item.kind).toBe('experience');
    expect((await agent.get('/api/wishlist?status=acquired')).body.total).toBe(1);
  });
});

describe('links, search, files, dashboard, stats, export/import, backups, settings', () => {
  let app: Express; let agent: Agent;
  beforeEach(async () => { ({ app } = await makeApp()); agent = await signedIn(app); });

  it('links two items both ways and unlinks', async () => {
    const p = (await agent.post('/api/projects').send({ name: 'Cabin' })).body.item;
    const j = (await agent.post('/api/journal/entries').send({ title: 'Cabin thoughts', contentHtml: '<p>x</p>' })).body.item;
    const linked = await agent.post('/api/links').send({ sourceType: 'journal', sourceId: j.id, targetType: 'project', targetId: p.id });
    expect(linked.status).toBe(201);
    const fromProject = (await agent.get(`/api/links?type=project&id=${p.id}`)).body.links;
    expect(fromProject.length).toBe(1);
    expect(fromProject[0].direction).toBe('incoming');
    expect(fromProject[0].item.title).toBe('Cabin thoughts');
    const picker = await agent.get('/api/links/picker?type=project&q=cab');
    expect(picker.body.items.length).toBe(1);
    await agent.delete(`/api/links/${linked.body.links[0].relationId}`);
    expect((await agent.get(`/api/links?type=project&id=${p.id}`)).body.links.length).toBe(0);
  });

  it('searches across modules', async () => {
    await agent.post('/api/projects').send({ name: 'Moss garden' });
    await agent.post('/api/notes').send({ title: 'Moss notes', content: 'moss grows slowly' });
    await agent.post('/api/books').send({ title: 'The Moss Book' });
    const res = await agent.get('/api/search?q=moss');
    const types = new Set(res.body.results.map((r: any) => r.type));
    expect(types.has('project')).toBe(true);
    expect(types.has('note')).toBe(true);
    expect(types.has('book')).toBe(true);
  });

  it('uploads, serves and deletes files, rejecting unsupported types', async () => {
    const up = await agent.post('/api/files').attach('file', PNG_1x1, { filename: 'leaf.png', contentType: 'image/png' }).field('itemType', 'memory').field('itemId', 'mem-1');
    expect(up.status).toBe(201);
    const id = up.body.item.id;
    const fetchRes = await agent.get(`/api/files/${id}`);
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.headers['content-type']).toContain('image/png');
    const bad = await agent.post('/api/files').attach('file', Buffer.from('MZ'), { filename: 'evil.exe', contentType: 'application/x-msdownload' });
    expect(bad.status).toBe(415);
    expect((await request(app).get(`/api/files/${id}`)).status).toBe(401);
    await agent.delete(`/api/files/${id}`);
    expect((await agent.get(`/api/files/${id}`)).status).toBe(404);
  });

  it('saves dashboard layouts and validates widget types', async () => {
    const dash = await agent.get('/api/dashboard');
    expect(dash.body.items.length).toBe(8);
    const put = await agent.put('/api/dashboard').send({ items: [{ type: 'today_habits', size: 'lg', title: 'My habits' }, { type: 'stats', size: 'sm' }] });
    expect(put.status).toBe(200);
    expect(put.body.items.map((w: any) => w.type)).toEqual(['today_habits', 'stats']);
    expect(put.body.items[0].title).toBe('My habits');
    expect((await agent.put('/api/dashboard').send({ items: [{ type: 'not_a_widget' }] })).status).toBe(400);
  });

  it('computes statistics and retrospectives from real data', async () => {
    await agent.post('/api/journal/entries').send({ title: 'Today', contentHtml: '<p>hi</p>', entryDate: new Date().toISOString().slice(0, 10) });
    const p = (await agent.post('/api/projects').send({ name: 'Done thing' })).body.item;
    await agent.patch(`/api/projects/${p.id}`).send({ status: 'completed' });
    const stats = await agent.get('/api/stats/overview');
    expect(stats.body.totals.journalEntries).toBe(1);
    expect(stats.body.totals.projectsCompleted).toBe(1);
    expect(stats.body.journalStreak).toBe(1);
    expect(stats.body.monthly.length).toBe(12);
    const key = new Date().toISOString().slice(0, 7);
    const retro = await agent.get(`/api/retrospectives?period=month&key=${key}`);
    expect(retro.body.data.journalCount).toBe(1);
    expect(retro.body.data.projectsCompleted.length).toBe(1);
    await agent.put('/api/retrospectives').send({ period: 'month', key, reflection: 'Good month.' });
    expect((await agent.get(`/api/retrospectives?period=month&key=${key}`)).body.reflection).toBe('Good month.');
  });

  it('exports, imports (merge and replace) and makes backups', async () => {
    const goal = (await agent.post('/api/goals').send({ title: 'Export me' })).body.item;
    await agent.post('/api/tasks').send({ title: 'Linked task', links: [{ type: 'goal', id: goal.id }] });
    const exp = await agent.get('/api/export');
    expect(exp.status).toBe(200);
    expect(exp.body.data.goals.length).toBe(1);
    expect(exp.body.data.settings.length).toBeGreaterThan(0);

    await agent.delete(`/api/goals/${goal.id}`);
    expect((await agent.get('/api/goals')).body.items.length).toBe(0);
    const merge = await agent.post('/api/import').send({ mode: 'merge', data: exp.body.data });
    expect(merge.status).toBe(200);
    expect((await agent.get('/api/goals')).body.items.length).toBe(1);

    await agent.post('/api/notes').send({ title: 'Extra note', content: 'not in export' });
    const replace = await agent.post('/api/import').send({ mode: 'replace', data: exp.body.data });
    expect(replace.status).toBe(200);
    expect((await agent.get('/api/notes')).body.items.length).toBe(0);
    expect((await agent.get('/api/goals')).body.items.length).toBe(1);

    const backup = await agent.post('/api/backups').send({});
    expect(backup.status).toBe(201);
    const list = await agent.get('/api/backups');
    expect(list.body.items.length).toBe(1);
    const dl = await agent.get(list.body.items[0].url);
    expect(dl.status).toBe(200);
    // Path traversal attempts are rejected.
    expect((await agent.get('/api/backups/..%2F..%2Flittlehome.db/download')).status).toBe(404);
  });

  it('validates input with helpful errors and rejects cross-origin writes', async () => {
    const bad = await agent.post('/api/goals').send({ title: '' });
    expect(bad.status).toBe(400);
    expect(typeof bad.body.error).toBe('string');
    const cross = await agent.post('/api/goals').set('Origin', 'https://evil.example').send({ title: 'x' });
    expect(cross.status).toBe(403);
  });
});
