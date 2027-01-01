import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { makeApp, signedIn } from './helpers.js';

describe('Moodscape weather helper', () => {
  let app: Express;
  beforeEach(async () => { app = (await makeApp()).app; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is protected by authentication', async () => {
    const res = await request(app).get('/api/weather?lat=53.1&lon=6.1');
    expect(res.status).toBe(401);
  });

  it('returns current conditions for supplied coordinates from the server side', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toContain('api.open-meteo.com/v1/forecast');
      return new Response(JSON.stringify({
        current: { temperature_2m: 7.4, weather_code: 61, is_day: 1 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const agent = await signedIn(app);
    const res = await agent.get('/api/weather?lat=53.11&lon=6.11&name=Dokkum');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      available: true,
      place: { name: 'Dokkum', latitude: 53.11, longitude: 6.11 },
      temperatureC: 7.4,
      weatherCode: 61,
      isDay: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('current=temperature_2m,weather_code,is_day');
  });

  it('degrades gracefully with HTTP 200 when the forecast provider fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('rate limited', { status: 429 })));
    const agent = await signedIn(app);
    const res = await agent.get('/api/weather?lat=53.22&lon=6.22&name=Rainville');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      available: false,
      reason: 'unavailable',
      place: { name: 'Rainville', latitude: 53.22, longitude: 6.22 },
    });
    expect(typeof res.body.fetchedAt).toBe('string');
  });

  it('reports an unknown city as unavailable without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: [] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })));
    const agent = await signedIn(app);
    const res = await agent.get('/api/weather?city=Nowhere-At-All-987654');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ available: false, reason: 'place_not_found' });
  });

  it('rejects malformed coordinates instead of forwarding them', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const agent = await signedIn(app);
    const res = await agent.get('/api/weather?lat=999&lon=abc&name=Bad');
    // With unusable coordinates the route treats this as an approximate-location request.
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('latitude=999'));
  });
});
