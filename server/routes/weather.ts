/** Small, privacy-minded weather lookup used by the Moodscape theme. */
import { Router } from 'express';
import { isIP } from 'node:net';

interface Place {
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

interface WeatherPayload {
  available: boolean;
  place?: Place;
  temperatureC?: number | null;
  weatherCode?: number | null;
  isDay?: boolean | null;
  fetchedAt: string;
  reason?: string;
}

const WEATHER_TTL = 15 * 60 * 1000;
const PLACE_TTL = 12 * 60 * 60 * 1000;
const FAIL_TTL = 4 * 60 * 1000;

const weatherCache = new Map<string, { at: number; data: WeatherPayload }>();
const placeCache = new Map<string, { at: number; place: Place | null }>();

async function fetchJson(url: string, timeoutMs = 6500): Promise<any> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'LittleHome/1.0 (personal weather theme)', Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Upstream ${res.status}`);
  return res.json();
}

function validCoords(lat: unknown, lon: unknown): { latitude: number; longitude: number } | null {
  const latitude = typeof lat === 'string' && lat.trim() !== '' ? Number(lat) : NaN;
  const longitude = typeof lon === 'string' && lon.trim() !== '' ? Number(lon) : NaN;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function cleanText(value: unknown, max = 80): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '';
}

function publicIp(raw: string | undefined): string | null {
  if (!raw) return null;
  const ip = raw.replace(/^::ffff:/, '').split(',')[0].trim();
  if (!isIP(ip)) return null;
  if (/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80)/i.test(ip)) return null;
  return ip;
}

async function locateByIp(ip: string | null): Promise<Place | null> {
  const key = ip ? `ip:${ip}` : 'ip:auto';
  const cached = placeCache.get(key);
  if (cached && Date.now() - cached.at < PLACE_TTL) return cached.place;
  try {
    const url = ip ? `https://ipwho.is/${encodeURIComponent(ip)}` : 'https://ipwho.is/';
    const data = await fetchJson(url, 5500);
    const latitude = Number(data?.latitude);
    const longitude = Number(data?.longitude);
    if (!data?.success || !Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('No location');
    const place: Place = {
      name: cleanText(data.city || data.region || 'Your area', 70) || 'Your area',
      region: cleanText(data.region, 70) || undefined,
      country: cleanText(data.country, 70) || undefined,
      latitude,
      longitude,
    };
    placeCache.set(key, { at: Date.now(), place });
    return place;
  } catch {
    placeCache.set(key, { at: Date.now(), place: null });
    return null;
  }
}

async function locateByCity(city: string): Promise<Place | null> {
  const key = `city:${city.toLowerCase()}`;
  const cached = placeCache.get(key);
  if (cached && Date.now() - cached.at < PLACE_TTL) return cached.place;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
    const data = await fetchJson(url, 5500);
    const hit = Array.isArray(data?.results) ? data.results[0] : null;
    const latitude = Number(hit?.latitude);
    const longitude = Number(hit?.longitude);
    if (!hit || !Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('No match');
    const place: Place = {
      name: cleanText(hit.name || city, 70) || city,
      region: cleanText(hit.admin1, 70) || undefined,
      country: cleanText(hit.country, 70) || undefined,
      latitude,
      longitude,
    };
    placeCache.set(key, { at: Date.now(), place });
    return place;
  } catch {
    placeCache.set(key, { at: Date.now(), place: null });
    return null;
  }
}

async function fetchWeather(place: Place): Promise<WeatherPayload> {
  const key = `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < (cached.data.available ? WEATHER_TTL : FAIL_TTL)) {
    return { ...cached.data, place };
  }
  try {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + `?latitude=${place.latitude.toFixed(4)}&longitude=${place.longitude.toFixed(4)}`
      + '&current=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=1';
    const data = await fetchJson(url, 6500);
    if (data?.error) throw new Error('Weather unavailable');
    const current = data?.current ?? {};
    const temperatureC = Number.isFinite(Number(current.temperature_2m)) ? Number(current.temperature_2m) : null;
    const weatherCode = Number.isFinite(Number(current.weather_code)) ? Number(current.weather_code) : null;
    const isDay = typeof current.is_day === 'number' ? current.is_day === 1 : null;
    const payload: WeatherPayload = {
      available: weatherCode !== null,
      place,
      temperatureC,
      weatherCode,
      isDay,
      fetchedAt: new Date().toISOString(),
    };
    weatherCache.set(key, { at: Date.now(), data: payload });
    return payload;
  } catch {
    const payload: WeatherPayload = { available: false, place, fetchedAt: new Date().toISOString(), reason: 'unavailable' };
    weatherCache.set(key, { at: Date.now(), data: payload });
    return payload;
  }
}

export function weatherRouter(): Router {
  const r = Router();

  r.get('/', async (req, res) => {
    const lat = req.query.lat;
    const lon = req.query.lon;
    const city = cleanText(req.query.city, 80);
    const name = cleanText(req.query.name, 80);
    let place: Place | null = null;

    const coords = validCoords(lat, lon);
    if (coords) {
      place = {
        name: name || 'Your location',
        latitude: coords.latitude,
        longitude: coords.longitude,
      };
    } else if (city) {
      place = await locateByCity(city);
      if (!place) {
        res.json({ available: false, fetchedAt: new Date().toISOString(), reason: 'place_not_found' } satisfies WeatherPayload);
        return;
      }
    } else {
      place = await locateByIp(publicIp(req.ip));
      if (!place) {
        res.json({ available: false, fetchedAt: new Date().toISOString(), reason: 'location_unavailable' } satisfies WeatherPayload);
        return;
      }
    }

    const payload = await fetchWeather(place);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.json(payload);
  });

  return r;
}
