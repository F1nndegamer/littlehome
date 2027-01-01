/**
 * Runtime for the Moodscape dynamic theme.
 *
 * It gathers local-time, journal-mood and weather signals, chooses one of the
 * 100 catalogue variants, and makes sure the painted variant never changes
 * more often than once every ten minutes. Selection and timers live outside
 * React so the correct palette is applied before the first render.
 */
import {
  DYNAMIC_VARIANT_BY_ID,
  DYNAMIC_VARIANTS,
  FONT_LABELS,
  FRAME_LABELS,
  MOOD_LABELS,
  PATTERN_LABELS,
  PHASE_LABELS,
  recentMoodHistory,
  SCENE_LABELS,
  SEASON_LABELS,
  SHAPE_LABELS,
  TEMP_LABELS,
  WEATHER_LABELS,
  dateKeyLocal,
  makeFactors,
  mixColor,
  selectDynamicVariant,
  variantFits,
  weatherKindFromCode,
  type DynamicFactors,
  type DynamicMoodPoint,
  type DynamicPalette,
  type DynamicVariant,
} from './dynamicCatalog';
import { FONTS, applyDynamicPaletteVars, getAppliedSkin, registerDynamicRepaint } from './theme';

export const DYNAMIC_HOLD_MS = 10 * 60 * 1000;
const STATE_KEY = 'lh-dynamic-state';
const MOOD_KEY = 'lh-dynamic-mood';
const AUTO_MOOD_KEY = 'lh-dynamic-auto-mood';
const MOOD_HISTORY_KEY = 'lh-dynamic-mood-history';
const WEATHER_KEY = 'lh-dynamic-weather';
const PLACE_KEY = 'lh-dynamic-place';

export type DynamicMoodSource = 'manual' | 'journal' | 'neutral';

export interface DynamicPlace {
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  source: 'approx' | 'city' | 'gps';
  savedAt: number;
}

interface WeatherRecord {
  available: boolean;
  place?: Omit<DynamicPlace, 'source' | 'savedAt'>;
  temperatureC?: number | null;
  weatherCode?: number | null;
  isDay?: boolean | null;
  fetchedAt: string;
  reason?: string;
}

interface DynamicState {
  variantId: string;
  changedAt: number;
}

export interface DynamicStatus {
  variantId: string;
  variantName: string;
  familyName: string;
  motif: DynamicVariant['motif'];
  phase: DynamicVariant['phase'];
  phaseLabel: string;
  note: string;
  familyId: string;
  scene: DynamicVariant['scene'];
  sceneLabel: string;
  pattern: DynamicVariant['pattern'];
  patternLabel: string;
  shape: DynamicVariant['shape'];
  shapeLabel: string;
  font: DynamicVariant['font'];
  fontLabel: string;
  frame: DynamicVariant['frame'];
  frameLabel: string;
  palette: DynamicPalette;
  mode: 'light' | 'dark';
  count: number;
  factors: DynamicFactors;
  mood: number;
  moodLabel: string;
  moodSource: DynamicMoodSource;
  moodHistory: DynamicMoodPoint[];
  weatherLabel: string;
  temperatureText: string;
  placeName: string;
  seasonLabel: string;
  changedAt: number;
  lockedUntil: number;
  weatherLoading: boolean;
  moodLoading: boolean;
  weatherUpdatedAt: string | null;
  active: boolean;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function readManualMood(): number | null {
  try {
    const raw = localStorage.getItem(MOOD_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
  } catch {
    return null;
  }
}

function readAutoMood(): { mood: number; at: number } | null {
  const raw = readJson<{ mood?: unknown; at?: unknown }>(AUTO_MOOD_KEY);
  if (!raw) return null;
  const mood = Number(raw.mood);
  const at = Number(raw.at);
  if (!Number.isInteger(mood) || mood < 1 || mood > 5 || !Number.isFinite(at)) return null;
  return { mood, at };
}

function readMoodHistory(): DynamicMoodPoint[] {
  const raw = readJson<unknown>(MOOD_HISTORY_KEY);
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const points: DynamicMoodPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { date?: unknown; mood?: unknown };
    const mood = Number(record.mood);
    const date = typeof record.date === 'string' ? record.date.slice(0, 10) : '';
    if (!Number.isInteger(mood) || mood < 1 || mood > 5 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (seen.has(date)) continue;
    seen.add(date);
    points.push({ date, mood });
  }
  return points.slice(-10);
}

function readWeather(): WeatherRecord | null {
  const raw = readJson<WeatherRecord>(WEATHER_KEY);
  if (!raw || typeof raw !== 'object' || typeof raw.fetchedAt !== 'string') return null;
  return raw;
}

function readPlace(): DynamicPlace | null {
  const raw = readJson<DynamicPlace>(PLACE_KEY);
  if (!raw || typeof raw !== 'object') return null;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (typeof raw.name !== 'string' || !raw.name) return null;
  return {
    name: raw.name.slice(0, 80),
    region: typeof raw.region === 'string' ? raw.region.slice(0, 80) : undefined,
    country: typeof raw.country === 'string' ? raw.country.slice(0, 80) : undefined,
    latitude,
    longitude,
    source: raw.source === 'city' || raw.source === 'gps' ? raw.source : 'approx',
    savedAt: Number.isFinite(Number(raw.savedAt)) ? Number(raw.savedAt) : 0,
  };
}

function readState(): DynamicState | null {
  const raw = readJson<DynamicState>(STATE_KEY);
  if (!raw || typeof raw.variantId !== 'string' || !DYNAMIC_VARIANT_BY_ID[raw.variantId]) return null;
  const changedAt = Number(raw.changedAt);
  if (!Number.isFinite(changedAt) || changedAt <= 0) return null;
  return { variantId: raw.variantId, changedAt };
}

let initialized = false;
let syncEnabled = false;
let currentVariant: DynamicVariant | null = null;
let currentState: DynamicState | null = null;
let currentFactors: DynamicFactors;
let manualMood: number | null = null;
let autoMood: { mood: number; at: number } | null = null;
let moodHistory: DynamicMoodPoint[] = [];
let weatherRecord: WeatherRecord | null = null;
let placeRecord: DynamicPlace | null = null;
let weatherLoading = false;
let moodLoading = false;
let holdTimer: number | null = null;
let tickTimer: number | null = null;
let weatherTimer: number | null = null;
let lastWeatherAttempt = 0;
let lastMoodAttempt = 0;
let moodFetchAvailable = true;

function baseFactors(now = new Date()): DynamicFactors {
  const weatherKind = weatherRecord?.available ? weatherKindFromCode(weatherRecord.weatherCode) : 'unknown';
  const mood = manualMood ?? autoMood?.mood ?? null;
  return makeFactors(now, {
    mood,
    weather: weatherKind,
    tempC: weatherRecord?.available ? weatherRecord.temperatureC : null,
  });
}

function moodSource(): DynamicMoodSource {
  if (manualMood !== null) return 'manual';
  if (autoMood?.mood) return 'journal';
  return 'neutral';
}

function effectiveMood(): number {
  return manualMood ?? autoMood?.mood ?? 3;
}

function currentPlaceLabel(): string {
  if (placeRecord?.name) return placeRecord.name;
  if (weatherRecord?.place?.name) return weatherRecord.place.name;
  return '';
}

function modeNow(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function variantName(variant: DynamicVariant): string {
  return variant.name;
}

function setDataAttrs(variant: DynamicVariant): void {
  const root = document.documentElement;
  root.dataset.dynamicVariant = variant.id;
  root.dataset.dynamicMotif = variant.motif;
  root.dataset.dynamicPhase = variant.phase;
  root.dataset.dynamicWeather = currentFactors.weather;
  root.dataset.dynamicPattern = variant.pattern;
  root.dataset.dynamicShape = variant.shape;
  root.dataset.dynamicFont = variant.font;
  root.dataset.dynamicFrame = variant.frame;
  root.dataset.dynamicScene = variant.scene;
}

const SHAPE_RADII: Record<DynamicVariant['shape'], { sm: number; base: number; lg: number }> = {
  soft: { sm: 8, base: 14, lg: 20 },
  round: { sm: 11, base: 18, lg: 25 },
  square: { sm: 4, base: 8, lg: 12 },
  pill: { sm: 12, base: 20, lg: 30 },
};

function paint(): void {
  if (!currentVariant) return;
  setDataAttrs(currentVariant);
  if (getAppliedSkin() !== 'dynamic') return;
  const mode = modeNow();
  const palette = currentVariant[mode];
  const shine = mode === 'light'
    ? mixColor(palette.accent, '#ffffff', 0.38)
    : mixColor(palette.accent, '#ffffff', 0.22);
  const font = FONTS[currentVariant.font];
  const radius = SHAPE_RADII[currentVariant.shape];
  applyDynamicPaletteVars(palette, {
    '--dyn-glow-a': rgba(palette.accent, mode === 'light' ? 0.22 : 0.17),
    '--dyn-glow-b': rgba(palette.primary, mode === 'light' ? 0.16 : 0.20),
    '--dyn-shine': shine,
    '--dyn-wash': mixColor(palette.bg, palette.primary, mode === 'light' ? 0.05 : 0.08),
    '--font-display': font.display,
    '--font-body': font.body,
    '--radius-sm': `${radius.sm}px`,
    '--radius': `${radius.base}px`,
    '--radius-lg': `${radius.lg}px`,
  });
}

function status(): DynamicStatus {
  const variant = currentVariant ?? DYNAMIC_VARIANTS[0];
  const mode = modeNow();
  const mood = effectiveMood();
  const temp = weatherRecord?.available ? weatherRecord.temperatureC : null;
  const temperatureText = typeof temp === 'number' && Number.isFinite(temp)
    ? `${Math.round(temp)}°C · ${TEMP_LABELS[currentFactors.temp]}`
    : '';
  return {
    variantId: variant.id,
    variantName: variantName(variant),
    familyName: variant.familyName,
    motif: variant.motif,
    phase: variant.phase,
    phaseLabel: PHASE_LABELS[variant.phase],
    note: variant.note,
    familyId: variant.familyId,
    scene: variant.scene,
    sceneLabel: SCENE_LABELS[variant.scene],
    pattern: variant.pattern,
    patternLabel: PATTERN_LABELS[variant.pattern],
    shape: variant.shape,
    shapeLabel: SHAPE_LABELS[variant.shape],
    font: variant.font,
    fontLabel: FONT_LABELS[variant.font],
    frame: variant.frame,
    frameLabel: FRAME_LABELS[variant.frame],
    palette: variant[mode],
    mode,
    count: DYNAMIC_VARIANTS.length,
    factors: currentFactors,
    mood,
    moodLabel: MOOD_LABELS[mood] ?? 'Steady',
    moodSource: moodSource(),
    moodHistory: moodHistory.map((point) => ({ ...point })),
    weatherLabel: WEATHER_LABELS[currentFactors.weather],
    temperatureText,
    placeName: currentPlaceLabel(),
    seasonLabel: SEASON_LABELS[currentFactors.season],
    changedAt: currentState?.changedAt ?? Date.now(),
    lockedUntil: (currentState?.changedAt ?? Date.now()) + DYNAMIC_HOLD_MS,
    weatherLoading,
    moodLoading,
    weatherUpdatedAt: weatherRecord?.fetchedAt ?? null,
    active: getAppliedSkin() === 'dynamic',
  };
}

export function getDynamicStatus(): DynamicStatus {
  return status();
}

function emit(): void {
  window.dispatchEvent(new CustomEvent('lh:dynamic', { detail: status() }));
}

function saveState(state: DynamicState): void {
  currentState = state;
  writeJson(STATE_KEY, state);
}

function clearHoldTimer(): void {
  if (holdTimer !== null) {
    window.clearTimeout(holdTimer);
    holdTimer = null;
  }
}

function scheduleHold(ms: number): void {
  clearHoldTimer();
  const delay = Math.max(250, ms) + 60;
  holdTimer = window.setTimeout(() => {
    holdTimer = null;
    evaluate();
  }, delay);
}

/**
 * Choose the variant that fits now, but never swap away from the current one
 * before its ten-minute hold has elapsed. If a swap is due early, arm a timer
 * for the moment the hold ends.
 */
function evaluate(): void {
  const now = Date.now();
  currentFactors = baseFactors(new Date(now));
  const saved = currentState;
  let variant = saved ? DYNAMIC_VARIANT_BY_ID[saved.variantId] : null;

  if (!variant) {
    variant = selectDynamicVariant(currentFactors);
    saveState({ variantId: variant.id, changedAt: now });
    clearHoldTimer();
  } else if (!variantFits(variant, currentFactors)) {
    const desired = selectDynamicVariant(currentFactors, variant);
    if (desired.id !== variant.id) {
      const lockedUntil = (saved?.changedAt ?? 0) + DYNAMIC_HOLD_MS;
      if (now >= lockedUntil) {
        variant = desired;
        saveState({ variantId: variant.id, changedAt: now });
        clearHoldTimer();
      } else {
        scheduleHold(lockedUntil - now);
      }
    } else {
      clearHoldTimer();
    }
    currentVariant = variant;
  } else {
    currentVariant = variant;
    clearHoldTimer();
  }

  currentVariant = variant;
  // Remember the factors that caused any pending switch so the status reflects them,
  // but keep painting the current variant until the hold expires.
  paint();
  emit();
}

function updateFactorsAndEvaluate(): void {
  evaluate();
}

/* ----------------------------------------------------------- weather service */

function savePlace(raw: Omit<DynamicPlace, 'source' | 'savedAt'>, source: DynamicPlace['source']): DynamicPlace {
  const place: DynamicPlace = { ...raw, source, savedAt: Date.now() };
  placeRecord = place;
  writeJson(PLACE_KEY, place);
  return place;
}

async function requestWeather(query: string): Promise<WeatherRecord | null> {
  try {
    const res = await fetch(`/api/weather${query ? `?${query}` : ''}`, { credentials: 'same-origin' });
    if (!res.ok) return null;
    const data = (await res.json()) as WeatherRecord;
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

function weatherIsFresh(): boolean {
  if (!weatherRecord) return false;
  const at = Date.parse(weatherRecord.fetchedAt);
  if (!Number.isFinite(at)) return false;
  const ttl = weatherRecord.available ? 20 * 60 * 1000 : 5 * 60 * 1000;
  return Date.now() - at < ttl;
}

/** Ask the server-side helper for weather using the saved place, or an approximate connection location. */
export async function syncDynamicWeather(force = false): Promise<void> {
  if (!initialized || !syncEnabled) return;
  if (!force && weatherIsFresh()) {
    updateFactorsAndEvaluate();
    return;
  }
  const now = Date.now();
  if (!force && now - lastWeatherAttempt < 60 * 1000) return;
  lastWeatherAttempt = now;
  weatherLoading = true;
  emit();
  try {
    let query = '';
    const place = placeRecord;
    if (place) {
      const staleAutoPlace = place.source === 'approx' && now - place.savedAt > 24 * 60 * 60 * 1000;
      if (!staleAutoPlace) {
        query = `lat=${encodeURIComponent(place.latitude)}&lon=${encodeURIComponent(place.longitude)}&name=${encodeURIComponent(place.name)}`;
      }
    }

    const data = await requestWeather(query);
    if (data) {
      weatherRecord = data;
      writeJson(WEATHER_KEY, data);
      if (data.place) {
        // Keep a manually chosen city/GPS place label; otherwise remember the approximate place.
        if (!place) savePlace(data.place, 'approx');
        else if (place.source === 'gps' && data.place.name && data.place.name !== 'Your location' && place.name === 'Your location') {
          savePlace({ ...place, name: data.place.name, region: data.place.region, country: data.place.country }, 'gps');
        }
      }
      updateFactorsAndEvaluate();
    } else if (placeRecord?.source === 'approx') {
      // Approximate location could not be refreshed; fall back to unknown weather, not a crash.
      updateFactorsAndEvaluate();
    }
  } finally {
    weatherLoading = false;
    lastWeatherAttempt = Date.now();
    emit();
  }
}

/** Set a manual weather city through the same-origin weather helper. */
export async function setDynamicWeatherCity(city: string): Promise<boolean> {
  const clean = city.trim().slice(0, 80);
  if (!clean) return false;
  weatherLoading = true;
  emit();
  try {
    const data = await requestWeather(`city=${encodeURIComponent(clean)}`);
    if (!data || !data.place) return false;
    savePlace(data.place, 'city');
    weatherRecord = data;
    writeJson(WEATHER_KEY, data);
    updateFactorsAndEvaluate();
    return true;
  } finally {
    weatherLoading = false;
    lastWeatherAttempt = Date.now();
    emit();
  }
}

/** Use precise browser location only when the user explicitly asks for it. */
export function useDynamicPreciseLocation(): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ ok: false, error: 'This browser does not share a location.' });
      return;
    }
    let settled = false;
    const finish = (result: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish({ ok: false, error: 'Location request timed out.' }), 9000);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        window.clearTimeout(timer);
        weatherLoading = true;
        emit();
        try {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const data = await requestWeather(`lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&name=${encodeURIComponent('Your location')}`);
          if (!data) { finish({ ok: false, error: 'Could not reach the weather service.' }); return; }
          const place = data.place ?? { name: 'Your location', latitude: lat, longitude: lon };
          savePlace({ name: place.name || 'Your location', region: place.region, country: place.country, latitude: lat, longitude: lon }, 'gps');
          weatherRecord = data;
          writeJson(WEATHER_KEY, data);
          updateFactorsAndEvaluate();
          finish({ ok: true });
        } finally {
          weatherLoading = false;
          lastWeatherAttempt = Date.now();
          emit();
        }
      },
      (err) => {
        window.clearTimeout(timer);
        const message = err.code === err.PERMISSION_DENIED
          ? 'Location permission was not granted.'
          : 'Your location is not available right now.';
        finish({ ok: false, error: message });
      },
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 8000 },
    );
  });
}

export function clearDynamicWeatherPlace(): void {
  placeRecord = null;
  try { localStorage.removeItem(PLACE_KEY); } catch { /* ignore */ }
  try { localStorage.removeItem(WEATHER_KEY); } catch { /* ignore */ }
  weatherRecord = null;
  lastWeatherAttempt = 0;
  updateFactorsAndEvaluate();
}

/* -------------------------------------------------------------- mood service */

/** Pull the most recent journal mood (within the last seven days). */
export async function syncDynamicMood(force = false): Promise<void> {
  if (!initialized || !syncEnabled) return;
  if (!moodFetchAvailable) return;
  const now = Date.now();
  if (!force && now - lastMoodAttempt < 2 * 60 * 1000) return;
  lastMoodAttempt = now;
  moodLoading = true;
  emit();
  try {
    const res = await fetch('/api/journal/entries?limit=30', { credentials: 'same-origin' });
    if (res.status === 401 || res.status === 403) {
      // Signed-out visitors still get a pleasant neutral Moodscape.
      moodFetchAvailable = false;
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as { items?: Array<{ mood?: unknown; entryDate?: unknown; updatedAt?: unknown }> };
    const items = Array.isArray(data.items) ? data.items : [];
    moodHistory = recentMoodHistory(items, 10);
    if (moodHistory.length) writeJson(MOOD_HISTORY_KEY, moodHistory);
    else { try { localStorage.removeItem(MOOD_HISTORY_KEY); } catch { /* ignore */ } }
    let found: { mood: number; at: number } | null = null;
    const freshnessFloor = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const item of items) {
      const mood = Number(item.mood);
      if (!Number.isInteger(mood) || mood < 1 || mood > 5) continue;
      const updated = typeof item.updatedAt === 'string' ? Date.parse(item.updatedAt) : NaN;
      const dateOnly = typeof item.entryDate === 'string' ? Date.parse(`${item.entryDate}T12:00:00`) : NaN;
      const at = Number.isFinite(updated) ? updated : dateOnly;
      if (!Number.isFinite(at) || at < freshnessFloor) continue;
      found = { mood, at };
      break;
    }
    autoMood = found;
    if (found) writeJson(AUTO_MOOD_KEY, found);
    else { try { localStorage.removeItem(AUTO_MOOD_KEY); } catch { /* ignore */ } }
    updateFactorsAndEvaluate();
  } catch {
    // Offline / transient error: keep the cached mood.
  } finally {
    moodLoading = false;
    lastMoodAttempt = Date.now();
    emit();
  }
}

/** A manual mood override (1-5), or null to follow the latest journal mood. */
export function setDynamicMood(mood: number | null): void {
  if (mood === null) {
    manualMood = null;
    try { localStorage.removeItem(MOOD_KEY); } catch { /* ignore */ }
  } else {
    const n = Math.max(1, Math.min(5, Math.round(mood)));
    manualMood = n;
    try { localStorage.setItem(MOOD_KEY, String(n)); } catch { /* ignore */ }
  }
  updateFactorsAndEvaluate();
  if (manualMood === null) void syncDynamicMood(true);
}

/* -------------------------------------------------------------- lifecycle */

/** Enable live mood/weather sync once the visitor is signed in. */
export function setDynamicSyncEnabled(enabled: boolean): void {
  syncEnabled = enabled;
  if (!enabled) {
    weatherLoading = false;
    moodLoading = false;
    emit();
    return;
  }
  void syncDynamicMood(false);
  void syncDynamicWeather(false);
}

export function refreshDynamicTheme(): void {
  if (!initialized) return;
  updateFactorsAndEvaluate();
  if (syncEnabled) {
    void syncDynamicMood(true);
    void syncDynamicWeather(true);
  }
}

export function initDynamicTheme(): void {
  if (initialized) return;
  initialized = true;
  manualMood = readManualMood();
  autoMood = readAutoMood();
  moodHistory = readMoodHistory();
  weatherRecord = readWeather();
  placeRecord = readPlace();
  currentFactors = baseFactors(new Date());
  currentState = readState();

  registerDynamicRepaint(() => paint());

  window.addEventListener('lh:skin', (event) => {
    const detail = (event as CustomEvent).detail;
    if (detail === 'dynamic') {
      evaluate();
    } else {
      emit();
    }
  });
  window.addEventListener('lh:theme', () => {
    // applyTheme already paints through the registered callback; just refresh listeners.
    if (getAppliedSkin() === 'dynamic') emit();
  });
  window.addEventListener('lh:refresh', () => {
    void syncDynamicMood(true);
    void syncDynamicWeather(true);
  });
  window.addEventListener('focus', () => {
    if (document.visibilityState === 'visible') evaluate();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      evaluate();
      if (currentState && Date.now() - currentState.changedAt > DYNAMIC_HOLD_MS) {
        void syncDynamicMood(false);
        void syncDynamicWeather(false);
      }
    }
  });

  evaluate();
  if (tickTimer !== null) window.clearInterval(tickTimer);
  tickTimer = window.setInterval(evaluate, 60 * 1000);
  if (weatherTimer !== null) window.clearInterval(weatherTimer);
  weatherTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void syncDynamicWeather(false);
  }, 10 * 60 * 1000);
}

/** Mostly useful for tests; production keeps the module's single runtime. */
export function getDynamicVariantCount(): number {
  return DYNAMIC_VARIANTS.length;
}

export { dateKeyLocal };
