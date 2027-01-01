import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import request from 'supertest';
import type { Express } from 'express';
import { makeApp } from './helpers.js';

/* ---- local AI + Open Library stub ---- */
interface StubState {
  reply: string | ((body: any) => string);
  status: number;
  requests: { messages: { role: string; content: string }[]; model: string }[];
  bookSearch: any;
  bookDetail: any;
  bookStatus: number;
}
const stub: StubState = { reply: '{}', status: 200, requests: [], bookSearch: { docs: [] }, bookDetail: {}, bookStatus: 200 };
let server: Server;
let baseUrl = '';
let app: Express;
let db: any;
let agent: ReturnType<typeof request.agent>;

/** Each test starts from a fresh temporary database, so no test depends on another. */
async function freshApp() {
  const made = await makeApp();
  app = made.app;
  db = made.db;
}

function jsonReply(content: string) {
  return JSON.stringify({ choices: [{ message: { content } }] });
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/v1/chat/completions') {
        const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
        stub.requests.push({ messages: body.messages ?? [], model: body.model });
        res.writeHead(stub.status, { 'Content-Type': 'application/json' });
        const content = typeof stub.reply === 'function' ? stub.reply(body) : stub.reply;
        res.end(stub.status === 200 ? jsonReply(content) : JSON.stringify({ error: { message: 'nope' } }));
        return;
      }
      if (url.pathname === '/search.json') {
        res.writeHead(stub.bookStatus, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(stub.bookSearch));
        return;
      }
      if (url.pathname.startsWith('/works/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(stub.bookDetail));
        return;
      }
      res.writeHead(404);
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  process.env.OPEN_LIBRARY_BASE_URL = baseUrl;
  process.env.AI_TIMEOUT_MS = '3000';
});

afterAll(async () => {
  delete process.env.OPEN_LIBRARY_BASE_URL;
  delete process.env.AI_TIMEOUT_MS;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function enableAi(ag: any, ag2?: any) {
  await ag.put('/api/settings').send({
    ai: { enabled: true, baseUrl: `${baseUrl}/v1`, model: 'stub-model', apiKey: 'test-key' },
  }).expect(200);
  void ag2;
}

beforeEach(async () => {
  stub.status = 200;
  stub.requests = [];
  stub.reply = '{}';
  stub.bookSearch = { docs: [] };
  stub.bookDetail = {};
  stub.bookStatus = 200;
  await freshApp();
  agent = request.agent(app);
  const setup = await agent.post('/api/auth/setup').send({ username: 'finn', password: 'a-good-password', displayName: 'Finn' });
  if (setup.status !== 201) throw new Error(`setup failed: ${setup.status} ${JSON.stringify(setup.body)}`);
  await agent.get('/api/dashboard');
});

const seedJournal = async (title: string, text: string, date: string) => {
  const html = `<p>${text}</p>`;
  const res = await agent.post('/api/journal/entries').send({ title, contentHtml: html, entryDate: date, isDraft: false }).expect(201);
  return res.body.item as any;
};

describe('daily pages', () => {
  it('aggregates everything recorded on a date and saves a reflection', async () => {
    // Calendar is unavailable in tests (CALENDAR_BASE_URL points to port 1): the page must still work.
    const journal = await seedJournal('Morning pages', 'Worked on the garden fence and felt calm.', '2026-03-14');
    await agent.post('/api/projects').send({ name: 'Garden shed' }).expect(201);
    const projects = (await agent.get('/api/projects').send({})).body.items;
    const project = projects.find((p: any) => p.name === 'Garden shed');
    const task = await agent.post('/api/tasks').send({ title: 'Paint the fence', projectId: project.id }).expect(201);
    await agent.patch(`/api/tasks/${task.body.item.id}`).send({ status: 'done' }).expect(200);
    db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run('2026-03-14T15:00:00.000Z', task.body.item.id);
    const habit = await agent.post('/api/habits').send({ name: 'Evening walk' }).expect(201);
    await agent.post(`/api/habits/${habit.body.item.id}/toggle`).send({ date: '2026-03-15' }).expect(200);
    db.prepare('UPDATE habit_logs SET date = ? WHERE habit_id = ?').run('2026-03-14', habit.body.item.id);
    const mem = await agent.post('/api/memories').send({ title: 'First crocus', date: '2026-03-14', location: 'Backyard' }).expect(201);
    const note = await agent.post('/api/notes').send({ title: 'Fence paint tips', content: 'Use a brush', category: 'note' }).expect(201);
    db.prepare('UPDATE notes SET created_at = ? WHERE id = ?').run('2026-03-14T09:00:00.000Z', note.body.item.id);
    const book = await agent.post('/api/books').send({ title: 'The Overstory', author: 'Richard Powers', status: 'reading' }).expect(201);
    db.prepare('UPDATE books SET started_at = ? WHERE id = ?').run('2026-03-14', book.body.item.id);
    await agent.post('/api/focus/categories').send({ name: 'Gardening' });
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const cat = cats.find((c: any) => c.name === 'Gardening') ?? cats[0];
    await agent.post('/api/focus/entries').send({ categoryId: cat.id, title: 'Fence work', entryDate: '2026-03-14', durationSeconds: 3600, projectId: project.id }).expect(201);

    const res = await agent.get('/api/daily/2026-03-14').expect(200);
    const p = res.body.item;
    expect(p.date).toBe('2026-03-14');
    expect(p.prevDate).toBe('2026-03-13');
    expect(p.nextDate).toBe('2026-03-15');
    expect(p.calendar.available).toBe(false);
    expect(p.journal.map((j: any) => j.id)).toContain(journal.id);
    expect(p.tasksCompleted.map((t: any) => t.title)).toContain('Paint the fence');
    expect(p.habitLogs.map((h: any) => h.name)).toContain('Evening walk');
    expect(p.memories.map((m: any) => m.id)).toContain(mem.body.item.id);
    expect(p.notes.map((n: any) => n.title)).toContain('Fence paint tips');
    expect(p.reading.some((r: any) => r.kind === 'started' && r.title === 'The Overstory')).toBe(true);
    expect(p.time.totalSeconds).toBe(3600);
    expect(p.projects.some((pr: any) => pr.name === 'Garden shed' && pr.reasons.includes('time tracked'))).toBe(true);
    expect(p.hasActivity).toBe(true);

    // Reflection is upserted on the same date: no duplicate daily pages or rows.
    await agent.put('/api/daily/2026-03-14').send({ reflection: 'A good day outside.' }).expect(200);
    await agent.put('/api/daily/2026-03-14').send({ reflection: 'A good day outside, updated.' }).expect(200);
    const again = await agent.get('/api/daily/2026-03-14').expect(200);
    expect(again.body.item.reflection).toBe('A good day outside, updated.');
    expect(db.prepare('SELECT COUNT(*) AS c FROM daily_reflections WHERE date = ?').get('2026-03-14').c).toBe(1);

    // Updates to the source record show up automatically (computed live).
    await agent.patch(`/api/journal/entries/${journal.id}`).send({ title: 'Morning pages, edited' }).expect(200);
    const edited = await agent.get('/api/daily/2026-03-14').expect(200);
    expect(edited.body.item.journal[0].title).toBe('Morning pages, edited');

    // Empty day is graceful.
    const empty = await agent.get('/api/daily/2001-01-01').expect(200);
    expect(empty.body.item.hasActivity).toBe(false);
    expect(empty.body.item.journal).toEqual([]);
    expect(empty.body.item.reflection).toBe('');
    await agent.get('/api/daily/not-a-date').expect(400);
  });

  it('provides a calendar-style monthly overview', async () => {
    await seedJournal('One', 'First day', '2026-04-02');
    const res = await agent.get('/api/daily?month=2026-04').expect(200);
    expect(res.body.daysInMonth).toBe(30);
    const day2 = res.body.days.find((d: any) => d.date === '2026-04-02');
    expect(day2.counts.journal).toBe(1);
    expect(day2.total).toBeGreaterThan(0);
    expect(res.body.withActivity).toBe(1);
  });
});

describe('future letters', () => {
  it('seals letters until the unlock date and hides sealed content everywhere', async () => {
    const old = new Date();
    // Use a fixed "today" far in the past via local dates to test sealing deterministically.
    const future = await agent.post('/api/letters').send({ title: 'Next New Year', content: 'SECRET_SEALED_WORDS', unlockDate: '2099-12-31' }).expect(201);
    expect(future.body.item.sealed).toBe(true);
    expect(JSON.stringify(future.body)).not.toContain('SECRET_SEALED_WORDS');
    const today = new Date();
    const pastDate = `${today.getFullYear() - 1}-01-01`;
    const unlocked = await agent.post('/api/letters').send({ title: 'Old letter', content: 'Unlocked content here', unlockDate: '2000-01-01' }).expect(400);
    void unlocked;
    // Insert an already-unlocked letter directly (the API only creates future letters).
    const uid = (db.prepare('SELECT id FROM users WHERE username = ?').get('finn') as { id: string }).id;
    db.prepare('INSERT INTO future_letters (id, user_id, title, content, unlock_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'letter-open', uid, 'A letter from the past', 'UNLOCKED_WORDS', pastDate, new Date().toISOString(), new Date().toISOString(),
    );
    const list = await agent.get('/api/letters').expect(200);
    expect(list.body.sealed.some((l: any) => l.title === 'Next New Year' && l.content === undefined)).toBe(true);
    expect(JSON.stringify(list.body)).not.toContain('SECRET_SEALED_WORDS');
    expect(list.body.unlocked.some((l: any) => l.content === 'UNLOCKED_WORDS')).toBe(true);
    expect(list.body.waitingCount).toBe(1);

    // Search never includes letters.
    const search = await agent.get('/api/search?q=SECRET_SEALED_WORDS').expect(200);
    expect(search.body.results).toEqual([]);
    const search2 = await agent.get('/api/search?q=UNLOCKED_WORDS').expect(200);
    expect(search2.body.results).toEqual([]);

    // GET single letter: sealed has no content; open letter marked opened.
    const sealedGet = await agent.get(`/api/letters/${future.body.item.id}`).expect(200);
    expect(sealedGet.body.item.sealed).toBe(true);
    expect(sealedGet.body.item.content).toBeUndefined();
    const opened = await agent.post('/api/letters/letter-open/open').expect(200);
    expect(opened.body.item.openedAt).toBeTruthy();
    await agent.post(`/api/letters/${future.body.item.id}/open`).expect(409);

    // Editing: allowed while sealed, refused after unlock.
    const edited = await agent.patch(`/api/letters/${future.body.item.id}`).send({ title: 'New Year 2099', content: 'Still sealed text' }).expect(200);
    expect(edited.body.item.title).toBe('New Year 2099');
    expect(JSON.stringify(edited.body)).not.toContain('Still sealed text');
    await agent.patch('/api/letters/letter-open').send({ content: 'changed' }).expect(409);

    // Unlock date must be in the future.
    await agent.patch(`/api/letters/${future.body.item.id}`).send({ unlockDate: '2001-01-01' }).expect(400);

    // Deleted letter disappears.
    await agent.delete(`/api/letters/${future.body.item.id}`).expect(200);
    await agent.get(`/api/letters/${future.body.item.id}`).expect(404);
  });

  it('keeps sealed letters out of Ask retrieval and AI prompts', async () => {
    await enableAi(agent);
    await agent.post('/api/letters').send({ title: 'Secret plan', content: 'The treasure is under the oak tree', unlockDate: '2099-06-01' }).expect(201);
    stub.reply = 'I could not find anything about that.';
    const res = await agent.post('/api/ask').send({ question: 'Where is the treasure under the oak tree?' }).expect(200);
    expect(stub.requests.length).toBe(0);
    expect(res.body.insufficient).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('treasure is under');
    const allPrompt = JSON.stringify(stub.requests);
    expect(allPrompt).not.toContain('Secret plan');
  });
});

describe('Ask Your Own Life', () => {
  it('works without AI: returns matching records and a clear note', async () => {
    const year = new Date().getFullYear();
    await seedJournal('March update', 'I was working on the greenhouse shelves in March.', `${year}-03-10`);
    const res = await agent.post('/api/ask').send({ question: 'What was I working on in March?' }).expect(200);
    expect(res.body.unavailable).toBe(true);
    expect(res.body.answer).toBeNull();
    expect(res.body.usedSources.some((s: any) => s.title === 'March update')).toBe(true);
    expect(res.body.note).toMatch(/not configured/i);
    await agent.get('/api/ask/conversations').expect(200);
  });

  it('retrieves relevant records, cites them, and keeps follow-up context', async () => {
    await enableAi(agent);
    const year = new Date().getFullYear();
    const j1 = await seedJournal('March build log', 'This March I spent most evenings building the greenhouse shelf.', `${year}-03-10`);
    await seedJournal('Summer holiday', 'We swam in the lake every day in July.', '2026-07-20');
    await agent.post('/api/books').send({ title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', status: 'finished', finishedAt: '2025-11-02' }).expect(201);
    await agent.post('/api/letters').send({ title: 'Sealed thing', content: 'untouchable words', unlockDate: '2099-01-01' }).expect(201);

    stub.reply = 'In March you were building the greenhouse shelf [S1].\n\nA thought: this sounds like a project you enjoyed returning to.';
    const res = await agent.post('/api/ask').send({ question: 'What was I working on in March?' }).expect(200);
    expect(res.body.unavailable).toBe(false);
    expect(res.body.conversationId).toBeTruthy();
    expect(res.body.message.content).toContain('[S1]');
    expect(res.body.cited).toEqual(['S1']);
    expect(res.body.usedSources[0].type).toBe('journal');
    expect(res.body.usedSources[0].id).toBe(j1.id);
    expect(res.body.usedSources.some((s: any) => s.title === 'Summer holiday')).toBe(false);

    // Prompt contains retrieved records, never sealed letters or unrelated entries.
    const prompt = JSON.stringify(stub.requests[0].messages);
    expect(prompt).toContain('greenhouse shelf');
    expect(prompt).not.toContain('untouchable words');
    expect(prompt).not.toContain('Summer holiday');
    expect(prompt).toMatch(/Only|ONLY/);

    // Follow-up question reuses the conversation and includes previous turns.
    stub.reply = 'You were building shelves [S1].';
    const follow = await agent.post('/api/ask').send({ conversationId: res.body.conversationId, question: 'And what about reading that month?' }).expect(200);
    expect(follow.body.conversationId).toBe(res.body.conversationId);
    const secondPrompt = stub.requests[1].messages;
    expect(secondPrompt.some((m: any) => m.role === 'assistant' && m.content.includes('greenhouse shelf'))).toBe(true);
    expect(secondPrompt.some((m: any) => m.role === 'user' && m.content.includes('What was I working on in March?'))).toBe(true);

    const conv = await agent.get(`/api/ask/conversations/${res.body.conversationId}`).expect(200);
    expect(conv.body.item.messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(conv.body.item.messages[1].sources.length).toBeGreaterThan(0);
    const list = await agent.get('/api/ask/conversations').expect(200);
    expect(list.body.items.length).toBe(1);
    await agent.delete(`/api/ask/conversations/${res.body.conversationId}`).expect(200);
    await agent.get(`/api/ask/conversations/${res.body.conversationId}`).expect(404);
  });

  it('answers "insufficient information" without calling AI when no records match', async () => {
    await enableAi(agent);
    stub.reply = 'should not be called';
    const res = await agent.post('/api/ask').send({ question: 'What did I write about quantum submarines?' }).expect(200);
    expect(stub.requests.length).toBe(0);
    expect(res.body.insufficient).toBe(true);
    expect(res.body.message.content).toMatch(/could not find/i);
    expect(res.body.usedSources).toEqual([]);
  });

  it('respects excluded modules in privacy settings', async () => {
    await enableAi(agent);
    await agent.put('/api/settings').send({ aiPrivacy: { excludedModules: ['journal'] } }).expect(200);
    await seedJournal('Private journal word zephyr', 'zephyr zephyr zephyr', '2026-05-01');
    await agent.post('/api/notes').send({ title: 'Zephyr note', content: 'zephyr notes' }).expect(201);
    stub.reply = 'From your note [S1].';
    const res = await agent.post('/api/ask').send({ question: 'What do my records say about the zephyr word?' }).expect(200);
    expect(res.body.usedSources.some((s: any) => s.type === 'journal')).toBe(false);
    expect(res.body.usedSources.some((s: any) => s.type === 'notes')).toBe(true);
    const prompt = JSON.stringify(stub.requests[0].messages);
    expect(prompt).not.toContain('zephyr zephyr');
    // Reset privacy.
    await agent.put('/api/settings').send({ aiPrivacy: { excludedModules: [], journalFollowups: true, journalIdeas: true } }).expect(200);
    const status = await agent.get('/api/ai/status').expect(200);
    expect(status.body.privacy.excludedModules).toEqual([]);
  });

  it('handles AI provider errors gracefully', async () => {
    await enableAi(agent);
    await seedJournal('Notes on woodworking', 'I built a small wooden stool for the kitchen.', '2026-06-01');
    stub.status = 429;
    const rate = await agent.post('/api/ask').send({ question: 'What did I build in woodworking?' });
    expect(rate.status).toBe(502);
    expect(rate.body.error).toMatch(/rate-limit/i);
    stub.status = 500;
    const err = await agent.post('/api/ask').send({ question: 'What did I build in woodworking?' });
    expect(err.status).toBe(502);
    expect(err.body.error).toMatch(/500/);
    // No half-saved conversation after a failed answer.
    const list = await agent.get('/api/ask/conversations').expect(200);
    expect(list.body.items.length).toBe(0);
  });
});

describe('AI goal breakdown', () => {
  it('returns validated suggestions without saving, and handles bad JSON', async () => {
    await enableAi(agent);
    stub.reply = JSON.stringify({
      milestones: [{ title: 'Run 5 km', dueDate: '2026-04-01' }, 'Run 10 km'],
      steps: ['Buy shoes', 'Plan a route'],
      firstTasks: [{ title: 'Download a couch-to-5k plan', description: 'Pick one and add dates' }, 'Book a gait check'],
      obstacles: [{ title: 'Rainy days', mitigation: 'Treadmill plan' }],
      timeline: { note: 'About 8 weeks', suggestedStart: '2026-02-01', suggestedTarget: '2026-04-01' },
    });
    const res = await agent.post('/api/ai/goal-breakdown').send({ title: 'Run a 5k', description: 'Get fitter this spring', targetDate: '2026-04-01' }).expect(200);
    expect(res.body.saved).toBe(false);
    expect(res.body.suggestion.milestones.length).toBe(2);
    expect(res.body.suggestion.firstTasks[0].title).toBe('Download a couch-to-5k plan');
    expect(res.body.suggestion.obstacles[0].mitigation).toBe('Treadmill plan');
    const prompt = JSON.stringify(stub.requests[0].messages);
    expect(prompt).toContain('Run a 5k');
    // Nothing was saved.
    expect((await agent.get('/api/goals')).body.items.length).toBe(0);
    expect((await agent.get('/api/tasks')).body.items.length).toBe(0);

    stub.reply = 'this is not json';
    const bad = await agent.post('/api/ai/goal-breakdown').send({ title: 'Learn Spanish' });
    expect(bad.status).toBe(502);
    stub.reply = JSON.stringify({ milestones: [], steps: [], firstTasks: [] });
    const empty = await agent.post('/api/ai/goal-breakdown').send({ title: 'Learn Spanish' });
    expect(empty.status).toBe(502);
  });

  it('applies an approved plan to an existing goal and links tasks', async () => {
    const goal = await agent.post('/api/goals').send({ title: 'Learn Spanish', description: 'Daily practice' }).expect(201);
    const res = await agent.post(`/api/goals/${goal.body.item.id}/apply-plan`).send({
      milestones: [{ title: 'Introduce myself', dueDate: '2026-02-01' }, { title: 'Read a short story' }],
      tasks: [{ title: 'Pick an app', description: 'Compare two options' }],
    }).expect(201);
    expect(res.body.created).toEqual({ milestones: 2, tasks: 1 });
    expect(res.body.item.milestones.length).toBe(2);
    const tasks = (await agent.get('/api/tasks')).body.items;
    expect(tasks.length).toBe(1);
    expect(tasks[0].title).toBe('Pick an app');
    const links = await agent.get(`/api/links?type=goal&id=${goal.body.item.id}`).expect(200);
    expect(links.body.links.some((l: any) => l.item.type === 'task' && l.item.title === 'Pick an app')).toBe(true);
    await agent.post(`/api/goals/${goal.body.item.id}/apply-plan`).send({}).expect(400);
    // AI disabled -> clear error.
    await agent.put('/api/settings').send({ ai: { enabled: false, baseUrl: '', model: '' } });
    const off = await agent.post('/api/ai/goal-breakdown').send({ title: 'Learn Spanish' });
    expect(off.status).toBe(501);
    await enableAi(agent);
  });
});

describe('journal follow-up questions and ideas', () => {
  it('generates at most one specific follow-up, allows answering or skipping', async () => {
    await enableAi(agent);
    const entry = await seedJournal('Long day at the pottery studio', 'The kiln cracked my favourite bowl today. I felt deflated after all that work.', '2026-02-11');
    stub.reply = 'What do you think caused the bowl to crack in the kiln?';
    const gen = await agent.post(`/api/journal/entries/${entry.id}/followup`).expect(201);
    expect(gen.body.created).toBe(true);
    expect(gen.body.followup.question).toMatch(/bowl to crack/i);
    // Second call returns the same question, does not call the AI again.
    const again = await agent.post(`/api/journal/entries/${entry.id}/followup`).expect(200);
    expect(again.body.created).toBe(false);
    expect(again.body.followup.question).toBe(gen.body.followup.question);
    expect(stub.requests.length).toBe(1);

    // Answer is saved with the original entry.
    const answered = await agent.post(`/api/journal/entries/${entry.id}/followup/answer`).send({ answer: 'Maybe it dried too fast.' }).expect(200);
    expect(answered.body.followup.status).toBe('answered');
    expect(answered.body.item.contentText).toContain('What do you think caused the bowl to crack');
    expect(answered.body.item.contentText).toContain('Maybe it dried too fast.');
    const loaded = await agent.get(`/api/journal/entries/${entry.id}`).expect(200);
    expect(loaded.body.item.followup.answer).toBe('Maybe it dried too fast.');
    // No more questions after answering.
    const third = await agent.post(`/api/journal/entries/${entry.id}/followup`).expect(200);
    expect(third.body.created).toBe(false);

    // Dismiss path on another entry.
    const e2 = await seedJournal('New recipe', 'I invented a lemon and rosemary cake for Sunday tea.', '2026-02-12');
    stub.reply = 'How did the lemon and rosemary cake turn out?';
    await agent.post(`/api/journal/entries/${e2.id}/followup`).expect(201);
    const dismissed = await agent.post(`/api/journal/entries/${e2.id}/followup/dismiss`).expect(200);
    expect(dismissed.body.followup.status).toBe('dismissed');
    await agent.post(`/api/journal/entries/${e2.id}/followup/answer`).send({ answer: 'x' }).expect(409);
    const after = await agent.post(`/api/journal/entries/${e2.id}/followup`).expect(200);
    expect(after.body.created).toBe(false);

    // Generic questions are rejected.
    const e3 = await seedJournal('Busy Tuesday', 'Meetings all morning and a long train ride home.', '2026-02-13');
    stub.reply = 'How did that make you feel?';
    const generic = await agent.post(`/api/journal/entries/${e3.id}/followup`);
    expect(generic.status).toBe(502);
    expect(stub.requests.length).toBe(4); // two attempts for the generic question (max two calls)
  });

  it('extracts ideas once, never auto-creates, and creates only on approval', async () => {
    await enableAi(agent);
    const entry = await seedJournal('Game idea', 'I keep thinking about a cozy game where you run a tiny bakery. I want to make a task to sketch the main character.', '2026-02-20');
    stub.reply = JSON.stringify({
      ideas: [
        { kind: 'project', title: 'Cozy bakery game', description: 'A small game about running a tiny bakery.' },
        { kind: 'task', title: 'Sketch the bakery main character', description: '' },
        { kind: 'bogus', title: 'Ignored' },
      ],
    });
    const res = await agent.post(`/api/journal/entries/${entry.id}/ideas`).expect(200);
    expect(res.body.items.length).toBe(2);
    expect(res.body.items[0].status).toBe('suggested');
    // Nothing created yet.
    expect((await agent.get('/api/projects')).body.items.length).toBe(0);
    expect((await agent.get('/api/tasks')).body.items.length).toBe(0);
    // Re-requesting returns stored ideas and does not call AI again.
    const again = await agent.post(`/api/journal/entries/${entry.id}/ideas`).expect(200);
    expect(again.body.items.length).toBe(2);
    expect(stub.requests.length).toBe(1);

    // Approve the project with an edited title.
    const projectIdea = res.body.items.find((i: any) => i.kind === 'project');
    const created = await agent.post(`/api/journal/ideas/${projectIdea.id}/create`).send({ title: 'Bakery game (edited)', description: 'Small cozy game.' }).expect(201);
    expect(created.body.created.type).toBe('project');
    const projects = (await agent.get('/api/projects')).body.items;
    expect(projects.length).toBe(1);
    expect(projects[0].name).toBe('Bakery game (edited)');
    // Linked to the journal entry.
    const entryLinks = await agent.get(`/api/links?type=journal&id=${entry.id}`).expect(200);
    expect(entryLinks.body.links.some((l: any) => l.item.type === 'project' && l.item.id === projects[0].id)).toBe(true);
    // Same idea cannot be created twice.
    await agent.post(`/api/journal/ideas/${projectIdea.id}/create`).send({}).expect(409);

    // Convert task idea to a task, goal idea type via changed kind to goal.
    const taskIdea = res.body.items.find((i: any) => i.kind === 'task');
    const taskRes = await agent.post(`/api/journal/ideas/${taskIdea.id}/create`).send({}).expect(201);
    expect(taskRes.body.created.type).toBe('task');
    const goalRes = await agent.post(`/api/journal/ideas/${taskIdea.id}/create`).send({ kind: 'goal', title: 'Nope' });
    expect(goalRes.status).toBe(409);

    // A second entry with the same idea fingerprint does not re-suggest it.
    const entry2 = await seedJournal('Bakery again', 'Still thinking about the cozy bakery game and sketches.', '2026-02-21');
    stub.reply = JSON.stringify({ ideas: [{ kind: 'project', title: 'Cozy bakery game', description: 'duplicate' }, { kind: 'note', title: 'Bakery lighting reference', description: 'Warm morning light.' }] });
    const res2 = await agent.post(`/api/journal/entries/${entry2.id}/ideas`).expect(200);
    expect(res2.body.items.some((i: any) => i.title === 'Cozy bakery game')).toBe(false);
    expect(res2.body.items.some((i: any) => i.title === 'Bakery lighting reference')).toBe(true);
    // Dismiss the note idea.
    const noteIdea = res2.body.items.find((i: any) => i.title === 'Bakery lighting reference');
    const dismissed = await agent.post(`/api/journal/ideas/${noteIdea.id}/dismiss`).expect(200);
    expect(dismissed.body.item.status).toBe('dismissed');
    // AI disabled: followup/ideas endpoints say so clearly.
    await agent.put('/api/settings').send({ ai: { enabled: false, baseUrl: '', model: '' } });
    const entry3 = await seedJournal('Another entry', 'Some longer text to trigger an idea check on the server.', '2026-02-22');
    const noAi = await agent.post(`/api/journal/entries/${entry3.id}/followup`);
    expect(noAi.status).toBe(501);
    await enableAi(agent);
  });
});

describe('personal rediscovery', () => {
  it('suggests on-this-day items, forgotten notes, inactive projects and stale goals with reasons', async () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const md = `${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const lastYear = `${today.getFullYear() - 1}-${md}`;
    const j = await seedJournal('Last year today', 'A walk in the snow.', lastYear);
    await agent.post('/api/memories').send({ title: 'Snow day', date: lastYear }).expect(201);
    const old = new Date(Date.now() - 200 * 86_400_000).toISOString();
    const note = await agent.post('/api/notes').send({ title: 'Forgotten note', content: 'Old thoughts' }).expect(201);
    db.prepare('UPDATE notes SET updated_at = ? WHERE id = ?').run(old, note.body.item.id);
    const project = await agent.post('/api/projects').send({ name: 'Old project' }).expect(201);
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(old, project.body.item.id);
    const goal = await agent.post('/api/goals').send({ title: 'Old goal' }).expect(201);
    db.prepare('UPDATE goals SET updated_at = ? WHERE id = ?').run(old, goal.body.item.id);
    // Recent project mention in an older journal entry.
    await agent.post('/api/projects').send({ name: 'Moon garden' }).expect(201);
    await seedJournal('Moon garden plan', 'I sketched a moon garden layout near the porch.', '2026-01-05');
    db.prepare('UPDATE projects SET updated_at = ? WHERE name = ?').run(new Date().toISOString(), 'Moon garden');

    const res = await agent.get('/api/rediscover').expect(200);
    expect(res.body.onThisDay.some((i: any) => i.type === 'journal' && i.id === j.id && /year/i.test(i.reason))).toBe(true);
    expect(res.body.onThisDay.some((i: any) => i.type === 'memory')).toBe(true);
    expect(res.body.forgottenNotes.some((i: any) => i.id === note.body.item.id && /days/.test(i.reason))).toBe(true);
    expect(res.body.inactiveProjects.some((i: any) => i.id === project.body.item.id && /updates/i.test(i.reason))).toBe(true);
    expect(res.body.staleGoals.some((i: any) => i.id === goal.body.item.id && /goal/i.test(i.reason))).toBe(true);
  });
});

describe('weekly life review', () => {
  it('gathers real week data and saves an editable draft with sources; regenerate works', async () => {
    // 2026-03-16 is a Monday; 2026-03-22 is the Sunday of that week.
    const week = '2026-03-16';
    await seedJournal('Monday note', 'Started planning the bike trip.', '2026-03-17');
    const t = await agent.post('/api/tasks').send({ title: 'Book hostel' }).expect(201);
    await agent.patch(`/api/tasks/${t.body.item.id}`).send({ status: 'done' }).expect(200);
    db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run('2026-03-18T12:00:00.000Z', t.body.item.id);
    await agent.post('/api/tasks').send({ title: 'Unfinished chore', dueDate: '2026-03-10' }).expect(201);
    const book = await agent.post('/api/books').send({ title: 'A book read this week', status: 'finished', finishedAt: '2026-03-20' }).expect(201);
    void book;
    const habit = await agent.post('/api/habits').send({ name: 'Stretch' }).expect(201);
    await agent.post(`/api/habits/${habit.body.item.id}/toggle`).send({ date: '2026-03-17' }).expect(200);
    const cat = (await agent.get('/api/focus/categories')).body.items[0];
    await agent.post('/api/focus/entries').send({ categoryId: cat.id, title: 'Bike prep', entryDate: '2026-03-19', durationSeconds: 1800 }).expect(201);

    const data = await agent.get(`/api/weekly-review?week=${week}`).expect(200);
    expect(data.body.from).toBe('2026-03-16');
    expect(data.body.to).toBe('2026-03-22');
    expect(data.body.weekStart).toBe('2026-03-16');
    expect(data.body.counts.journal).toBeGreaterThanOrEqual(1);
    expect(data.body.counts.tasksCompleted).toBeGreaterThanOrEqual(1);
    expect(data.body.counts.overdueTasks).toBeGreaterThanOrEqual(1);
    expect(data.body.books.finished.some((b: any) => b.title === 'A book read this week')).toBe(true);
    expect(data.body.time.totalMinutes).toBeGreaterThanOrEqual(30);
    expect(data.body.review.content).toBe('');

    // Without AI: generate returns 501, manual save still works.
    await agent.post('/api/weekly-review/generate').send({ week }).expect(501);
    await agent.put('/api/weekly-review').send({ week, content: 'My own notes for the week.' }).expect(200);
    expect((await agent.get(`/api/weekly-review?week=${week}`)).body.review.content).toBe('My own notes for the week.');

    await enableAi(agent);
    stub.reply = JSON.stringify({
      summary: 'A week with a little planning and a bike trip taking shape.',
      moments: [{ text: 'You started planning the bike trip', refs: ['S1'] }],
      progress: [{ text: 'Finished Book hostel', refs: ['S2', 'S99'] }],
      unfinished: [{ text: 'One chore is still open, to come back to when it fits', refs: ['S3'] }],
      connections: [{ text: 'Reading and planning both appeared this week', refs: ['S1', 'S4'] }],
      questions: ['What would make the bike trip feel easier to start?'],
      priorities: [{ text: 'Pick a hostel', refs: ['S2'] }],
    });
    const gen = await agent.post('/api/weekly-review/generate').send({ week }).expect(200);
    expect(gen.body.review.content).toContain('## Summary');
    expect(gen.body.review.content).toContain('[S1]');
    expect(gen.body.review.content).not.toContain('S99'); // unknown citation dropped
    expect(gen.body.review.sources.length).toBeGreaterThan(3);
    expect(gen.body.review.sources.some((s: any) => s.type === 'journal' && s.id)).toBe(true);
    const prompt = JSON.stringify(stub.requests[0].messages);
    expect(prompt).toContain('Started planning the bike trip');
    expect(prompt).toMatch(/Do not invent/i);
    expect(prompt).toMatch(/guilt|failure/i);

    // Manual edit is kept; regenerate replaces it.
    await agent.put('/api/weekly-review').send({ week, content: 'Edited draft [S1].' }).expect(200);
    const saved = await agent.get(`/api/weekly-review?week=${week}`).expect(200);
    expect(saved.body.review.content).toBe('Edited draft [S1].');
    expect(saved.body.review.sources.length).toBeGreaterThan(3); // sources kept on manual save
    stub.reply = JSON.stringify({ summary: 'Second take.', moments: [], progress: [], unfinished: [], connections: [], questions: [], priorities: [] });
    const regen = await agent.post('/api/weekly-review/generate').send({ week }).expect(200);
    expect(regen.body.review.content).toContain('Second take.');
    // Invalid structured reply is rejected cleanly.
    stub.reply = 'not json at all';
    const bad = await agent.post('/api/weekly-review/generate').send({ week });
    expect(bad.status).toBe(502);
    await agent.put('/api/settings').send({ ai: { enabled: false, baseUrl: '', model: '' } });
  });
});

describe('Open Library book lookup', () => {
  it('searches, maps fields, fetches details, and handles failures without AI', async () => {
    stub.bookSearch = {
      docs: [
        { key: '/works/OL1W', title: 'The Overstory', author_name: ['Richard Powers'], first_publish_year: 2018, cover_i: 123, isbn: ['9780393635521', '039363552X'], publisher: ['W. W. Norton'], number_of_pages_median: 502 },
        { key: '/works/OL2W', title: 'The Overstory: A Novel', author_name: ['Richard Powers'], first_publish_year: 2019, cover_i: undefined, isbn: [], publisher: [], number_of_pages_median: 510 },
      ],
    };
    stub.bookDetail = { description: { value: 'A novel about trees and people.' }, covers: [456], first_publish_year: 2018 };
    const res = await agent.get('/api/book-lookup?q=The%20Overstory').expect(200);
    expect(res.body.items.length).toBe(2);
    expect(res.body.items[0]).toMatchObject({
      key: '/works/OL1W', title: 'The Overstory', author: 'Richard Powers', publishYear: 2018,
      isbn: '9780393635521', publisher: 'W. W. Norton', pages: 502,
    });
    expect(res.body.items[0].coverUrl).toContain('/b/id/123-M.jpg');
    expect(res.body.items[1].coverUrl).toBe('');

    const isbn = await agent.get('/api/book-lookup?q=9780393635521').expect(200);
    expect(isbn.body.items[0].isbn).toBe('9780393635521');

    const detail = await agent.get('/api/book-lookup/detail?key=%2Fworks%2FOL1W').expect(200);
    expect(detail.body.item.description).toBe('A novel about trees and people.');
    expect(detail.body.item.coverUrl).toContain('/b/id/456-M.jpg');
    await agent.get('/api/book-lookup/detail?key=https%3A%2F%2Fevil.example').expect(400);

    stub.bookStatus = 503;
    const down = await agent.get('/api/book-lookup?q=anything');
    expect(down.status).toBe(502);
    expect(down.body.error).toMatch(/Open Library/);
    stub.bookStatus = 200;
    stub.bookSearch = { docs: [] };
    const none = await agent.get('/api/book-lookup?q=zzzzzz').expect(200);
    expect(none.body.items).toEqual([]);
    // Empty query short-circuits.
    expect((await agent.get('/api/book-lookup?q=a').expect(200)).body.items).toEqual([]);
  });

  it('stores the extra book fields through the normal books API', async () => {
    const created = await agent.post('/api/books').send({
      title: 'The Overstory', author: 'Richard Powers', isbn: '9780393635521', publishYear: 2018,
      publisher: 'W. W. Norton', description: 'A novel about trees.', totalPages: 502, coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg',
    }).expect(201);
    expect(created.body.item.isbn).toBe('9780393635521');
    expect(created.body.item.publishYear).toBe(2018);
    const fetched = await agent.get(`/api/books/${created.body.item.id}`).expect(200);
    expect(fetched.body.item.description).toBe('A novel about trees.');
    expect(fetched.body.item.publisher).toBe('W. W. Norton');
  });
});

describe('privacy, auth and data isolation', () => {
  it('requires authentication for all new routes', async () => {
    const anon = request(app);
    for (const [method, path] of [
      ['get', '/api/daily/2026-01-01'], ['get', '/api/letters'], ['get', '/api/ask/conversations'], ['post', '/api/ask'],
      ['get', '/api/rediscover'], ['get', '/api/weekly-review'], ['get', '/api/book-lookup?q=test'], ['post', '/api/ai/goal-breakdown'],
    ] as const) {
      const res = await (anon as any)[method](path).send(method === 'post' ? { question: 'hello there' } : undefined);
      expect(res.status).toBe(401);
    }
  });

  it('keeps records separated between users', async () => {
    const a = agent;
    const letter = await a.post('/api/letters').send({ title: 'Mine', content: 'private words', unlockDate: '2099-01-01' }).expect(201);
    db.prepare('UPDATE future_letters SET unlock_date = ? WHERE id = ?').run('2000-01-01', letter.body.item.id);
    const conv = await a.post('/api/ask').send({ question: 'What notes mention alpha?' }).expect(200);
    void conv;
    // Second user with their own session in the same database.
    db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'user-b', 'other', 'Other', (await import('bcryptjs')).default.hashSync('a-good-password', 4), new Date().toISOString(),
    );
    const b = request.agent(app);
    await b.post('/api/auth/login').send({ username: 'other', password: 'a-good-password' }).expect(200);
    await b.get('/api/dashboard');
    const lettersB = await b.get('/api/letters').expect(200);
    expect(lettersB.body.unlocked).toEqual([]);
    await b.get(`/api/letters/${letter.body.item.id}`).expect(404);
    await b.delete(`/api/letters/${letter.body.item.id}`).expect(404);
    const convsB = await b.get('/api/ask/conversations').expect(200);
    expect(convsB.body.items).toEqual([]);
    // Daily reflection is user-specific.
    await a.put('/api/daily/2026-05-05').send({ reflection: 'User A reflection' }).expect(200);
    const dayB = await b.get('/api/daily/2026-05-05').expect(200);
    expect(dayB.body.item.reflection).toBe('');
  });

  it('includes new user tables in export and respects existing rows on import', async () => {
    const a = agent;
    await a.post('/api/letters').send({ title: 'Exported letter', content: 'letter body', unlockDate: '2099-02-02' }).expect(201);
    await a.put('/api/daily/2026-07-07').send({ reflection: 'Export me' }).expect(200);
    const exp = await a.get('/api/export').expect(200);
    expect(exp.body.data.future_letters.some((l: any) => l.title === 'Exported letter')).toBe(true);
    expect(exp.body.data.daily_reflections.some((r: any) => r.reflection === 'Export me')).toBe(true);
    expect(Array.isArray(exp.body.data.ai_conversations)).toBe(true);
    await a.post('/api/import').send({ mode: 'merge', data: exp.body.data }).expect(200);
  });
});
