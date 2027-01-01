/**
 * The Moodscape catalogue and context engine.
 *
 * Twenty hand-tuned colour families cross five times of day to make exactly
 * 100 named, polished variants. Everything in this file is pure so the
 * selector can be unit-tested without a browser.
 */

export type DynamicPhase = 'dawn' | 'morning' | 'afternoon' | 'dusk' | 'night';
export type DynamicWeather = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog' | 'unknown';
export type DynamicSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type DynamicDayType = 'weekday' | 'weekend';
export type DynamicTemp = 'freezing' | 'cold' | 'mild' | 'warm' | 'unknown';
export type DynamicMotif = 'ember' | 'petal' | 'wave' | 'mist' | 'leaf' | 'star' | 'sun' | 'rain' | 'snow' | 'quilt' | 'moon';
export type DynamicPattern = 'glow' | 'dots' | 'rain' | 'leaves' | 'waves' | 'stars' | 'quilt' | 'linen' | 'mist' | 'bokeh' | 'rays' | 'snow';
export type DynamicShape = 'soft' | 'round' | 'square' | 'pill';
export type DynamicFont = 'storybook' | 'clean' | 'typewriter';
export type DynamicFrame = 'paper' | 'window' | 'quilt' | 'pressed' | 'postcard';
/** Twenty hand-drawn scene compositions used by the 100 full themes. */
export type DynamicSceneKind =
  | 'hearth-kitchen' | 'rose-window' | 'sea-porthole' | 'fog-attic' | 'greenhouse'
  | 'observatory' | 'breakfast-table' | 'tea-shelf' | 'reading-nook' | 'bakery'
  | 'rain-window' | 'snow-cabin' | 'clay-balcony' | 'orchard-bench' | 'lake-dock'
  | 'wood-desk' | 'cocoa-nightstand' | 'beach-hut' | 'wildflower-jar' | 'rooftop-stars';

export interface DynamicPalette {
  bg: string;
  surface: string;
  text: string;
  primary: string;
  accent: string;
}

export interface DynamicMoodPoint {
  date: string;
  mood: number;
}

export interface DynamicFactors {
  phase: DynamicPhase;
  weather: DynamicWeather;
  mood: number;
  season: DynamicSeason;
  dayType: DynamicDayType;
  temp: DynamicTemp;
  /** Local calendar day, used only as a stable tie-breaker. */
  dateKey: string;
}

export interface DynamicFamily {
  id: string;
  name: string;
  motif: DynamicMotif;
  /** Inclusive mood range (1 low, 5 bright). */
  moods: [number, number];
  weathers: DynamicWeather[];
  seasons: DynamicSeason[];
  phases: DynamicPhase[];
  days: DynamicDayType | 'any';
  temps: DynamicTemp[];
  light: Omit<DynamicPalette, 'text'>;
  dark: Omit<DynamicPalette, 'text'>;
  note: string;
}

export interface DynamicVariant {
  id: string;
  name: string;
  familyId: string;
  familyName: string;
  motif: DynamicMotif;
  phase: DynamicPhase;
  note: string;
  /** The theme-defining design pieces: not just a recolor. */
  scene: DynamicSceneKind;
  pattern: DynamicPattern;
  shape: DynamicShape;
  font: DynamicFont;
  frame: DynamicFrame;
  light: DynamicPalette;
  dark: DynamicPalette;
}

export const PHASE_LABELS: Record<DynamicPhase, string> = {
  dawn: 'Dawn', morning: 'Morning', afternoon: 'Afternoon', dusk: 'Dusk', night: 'Night',
};

export const PHASE_ICONS: Record<DynamicPhase, string> = {
  dawn: 'Sunrise', morning: 'Sun', afternoon: 'Golden sun', dusk: 'Sunset', night: 'Moon',
};

export const WEATHER_LABELS: Record<DynamicWeather, string> = {
  clear: 'Clear sky', cloudy: 'Soft clouds', rain: 'Rain', storm: 'Stormy', snow: 'Snow', fog: 'Fog', unknown: 'Weather unknown',
};

export const SEASON_LABELS: Record<DynamicSeason, string> = {
  spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter',
};

export const MOOD_LABELS: Record<number, string> = {
  1: 'Low and quiet', 2: 'Tender', 3: 'Steady', 4: 'Warm', 5: 'Bright',
};

export const DAY_TYPE_LABELS: Record<DynamicDayType, string> = {
  weekday: 'Weekday', weekend: 'Weekend',
};

export const TEMP_LABELS: Record<DynamicTemp, string> = {
  freezing: 'Freezing', cold: 'Cold', mild: 'Mild', warm: 'Warm', unknown: 'Temperature unknown',
};

const ALL_SEASONS: DynamicSeason[] = ['spring', 'summer', 'autumn', 'winter'];
const ALL_PHASES: DynamicPhase[] = ['dawn', 'morning', 'afternoon', 'dusk', 'night'];
const ALL_WEATHER: DynamicWeather[] = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];

/* --------------------------------------------------------------- color maths */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[r, g, b].map((n) => clamp(n).toString(16).padStart(2, '0')).join('')}`;
}

export function mixColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function channelLum(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLum(r) + 0.7152 * channelLum(g) + 0.0722 * channelLum(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Gently nudge a colour toward black or white until it reads clearly on `bg`. */
function ensureContrast(color: string, bg: string, min: number): string {
  let out = color;
  const target = luminance(bg) > 0.45 ? '#090807' : '#fffdf8';
  for (let i = 0; i < 24 && contrastRatio(out, bg) < min; i += 1) out = mixColor(out, target, 0.075);
  return out;
}

/* --------------------------------------------------------------- palette shapes */

interface BaseSeed {
  light: Omit<DynamicPalette, 'text'>;
  dark: Omit<DynamicPalette, 'text'>;
}

interface PhaseTint {
  bg: string;
  surface: string;
  primary: string;
  accent: string;
  amount: number;
}

const LIGHT_TINTS: Record<DynamicPhase, PhaseTint> = {
  dawn: { bg: '#efd7df', surface: '#fff4ef', primary: '#725a80', accent: '#e5a99a', amount: 0.10 },
  morning: { bg: '#f8f8ee', surface: '#ffffff', primary: '#326553', accent: '#e7c16e', amount: 0.075 },
  afternoon: { bg: '#f5dbb2', surface: '#fff4da', primary: '#76502f', accent: '#eeae4e', amount: 0.095 },
  dusk: { bg: '#e3bec7', surface: '#ffe7d8', primary: '#68405f', accent: '#e48652', amount: 0.13 },
  night: { bg: '#796777', surface: '#dbc9c7', primary: '#443a54', accent: '#e4a553', amount: 0.12 },
};

const DARK_TINTS: Record<DynamicPhase, PhaseTint> = {
  dawn: { bg: '#322534', surface: '#40303f', primary: '#d2a9c2', accent: '#eeb8a2', amount: 0.15 },
  morning: { bg: '#142522', surface: '#1e332d', primary: '#a8d3bc', accent: '#e7c37e', amount: 0.13 },
  afternoon: { bg: '#2e2418', surface: '#3d2e1d', primary: '#e3b985', accent: '#f2bf67', amount: 0.13 },
  dusk: { bg: '#2c1e31', surface: '#3d283c', primary: '#d3a1ba', accent: '#ef9a6d', amount: 0.15 },
  night: { bg: '#0d111c', surface: '#151b2c', primary: '#a9bae1', accent: '#e2c58a', amount: 0.17 },
};

function derivePalette(seed: BaseSeed, phase: DynamicPhase, mode: 'light' | 'dark'): DynamicPalette {
  const base = seed[mode];
  const tint = (mode === 'light' ? LIGHT_TINTS : DARK_TINTS)[phase];
  const blend = (color: string, toward: string, multiplier = 1) => mixColor(color, toward, Math.min(0.32, tint.amount * multiplier));
  const bg = blend(base.bg, tint.bg, 1.15);
  const surface = blend(base.surface, tint.surface, 0.9);
  const primary = ensureContrast(blend(base.primary, tint.primary, 0.65), bg, mode === 'light' ? 4.5 : 4.2);
  const accent = ensureContrast(blend(base.accent, tint.accent, 0.9), bg, mode === 'light' ? 3.0 : 3.0);
  const inkSeed = mode === 'light' ? mixColor('#2a2420', primary, 0.12) : mixColor('#f4efe6', accent, 0.10);
  const text = ensureContrast(inkSeed, surface, mode === 'light' ? 8.5 : 8.0);
  return { bg, surface, text, primary, accent };
}

function seed(light: Omit<DynamicPalette, 'text'>, dark: Omit<DynamicPalette, 'text'>): BaseSeed {
  return { light, dark };
}

/* --------------------------------------------------------------- 20 families */

export const DYNAMIC_FAMILIES: DynamicFamily[] = [
  {
    id: 'amber-hearth', name: 'Amber Hearth', motif: 'ember', moods: [3, 4], weathers: ['clear', 'cloudy'], seasons: ['autumn', 'winter'],
    phases: ['afternoon', 'dusk', 'night'], days: 'any', temps: ['cold', 'mild'], note: 'Cinnamon paper, honey lamplight and a low ember glow.',
    ...seed(
      { bg: '#f6ead8', surface: '#fff9ee', primary: '#a55732', accent: '#d89942' },
      { bg: '#1c1411', surface: '#2a1c17', primary: '#e6a06c', accent: '#efc06e' },
    ),
  },
  {
    id: 'rose-linen', name: 'Rose Linen', motif: 'petal', moods: [3, 4], weathers: ['clear', 'cloudy', 'fog'], seasons: ['spring', 'summer'],
    phases: ['dawn', 'morning', 'afternoon'], days: 'any', temps: ['mild', 'warm'], note: 'Pressed rose petals on sun-warmed linen.',
    ...seed(
      { bg: '#f6e7e1', surface: '#fff8f4', primary: '#9b5363', accent: '#d79686' },
      { bg: '#21161a', surface: '#301f25', primary: '#e2a4ae', accent: '#e8b59d' },
    ),
  },
  {
    id: 'sea-glass', name: 'Sea Glass', motif: 'wave', moods: [2, 3], weathers: ['cloudy', 'fog', 'rain'], seasons: ['spring', 'summer'],
    phases: ['morning', 'afternoon', 'dusk'], days: 'any', temps: ['mild', 'cold'], note: 'Tumbled sea glass and cool salt air on the windowsill.',
    ...seed(
      { bg: '#e5f0eb', surface: '#f8fcfa', primary: '#2f6b68', accent: '#62a49a' },
      { bg: '#101d1d', surface: '#182a29', primary: '#84c9c0', accent: '#d5b270' },
    ),
  },
  {
    id: 'lavender-fog', name: 'Lavender Fog', motif: 'mist', moods: [1, 3], weathers: ['fog', 'cloudy', 'rain'], seasons: ['autumn', 'winter', 'spring'],
    phases: ['dawn', 'dusk', 'night'], days: 'any', temps: ['cold', 'mild'], note: 'Soft violet mist over a quiet garden path.',
    ...seed(
      { bg: '#eee8f1', surface: '#faf7fb', primary: '#66527e', accent: '#a08ab7' },
      { bg: '#191521', surface: '#231d30', primary: '#b9a3d2', accent: '#d6b98d' },
    ),
  },
  {
    id: 'moss-garden', name: 'Moss Garden', motif: 'leaf', moods: [3, 4], weathers: ['clear', 'cloudy', 'fog'], seasons: ['spring', 'summer', 'autumn'],
    phases: ['dawn', 'morning', 'afternoon'], days: 'weekend', temps: ['mild', 'warm'], note: 'Damp moss, crushed leaves and a deep green hush.',
    ...seed(
      { bg: '#e8efdf', surface: '#f9fbf4', primary: '#4c6e3d', accent: '#a28b46' },
      { bg: '#121a10', surface: '#1b2617', primary: '#94b57e', accent: '#d2b06b' },
    ),
  },
  {
    id: 'blue-hour', name: 'Blue Hour', motif: 'star', moods: [1, 3], weathers: ['clear', 'cloudy', 'snow'], seasons: ['autumn', 'winter'],
    phases: ['dawn', 'dusk', 'night'], days: 'any', temps: ['freezing', 'cold'], note: 'The hush just after sunset, all indigo and first stars.',
    ...seed(
      { bg: '#e6e9f1', surface: '#f8f9fc', primary: '#3e5278', accent: '#a4864f' },
      { bg: '#0f1422', surface: '#171f34', primary: '#a8b9e0', accent: '#dfbd78' },
    ),
  },
  {
    id: 'apricot-milk', name: 'Apricot Milk', motif: 'sun', moods: [4, 5], weathers: ['clear', 'cloudy'], seasons: ['spring', 'summer'],
    phases: ['dawn', 'morning', 'afternoon'], days: 'weekend', temps: ['mild', 'warm'], note: 'A creamy sunrise palette with jammy apricot edges.',
    ...seed(
      { bg: '#faeadc', surface: '#fff9f2', primary: '#a95532', accent: '#de9f59' },
      { bg: '#221813', surface: '#31221a', primary: '#eab384', accent: '#efc16e' },
    ),
  },
  {
    id: 'pine-tea', name: 'Pine Tea', motif: 'leaf', moods: [2, 4], weathers: ['cloudy', 'rain', 'fog'], seasons: ['autumn', 'winter', 'spring'],
    phases: ['morning', 'afternoon', 'dusk'], days: 'any', temps: ['cold', 'mild'], note: 'Steamed pine needles, pale jade and sweet hay.',
    ...seed(
      { bg: '#e8efe7', surface: '#f9fbf8', primary: '#356153', accent: '#89994e' },
      { bg: '#111a16', surface: '#1a2720', primary: '#86b5a1', accent: '#cfb16f' },
    ),
  },
  {
    id: 'ember-plum', name: 'Ember Plum', motif: 'star', moods: [3, 4], weathers: ['clear', 'snow', 'cloudy'], seasons: ['autumn', 'winter'],
    phases: ['dusk', 'night'], days: 'weekend', temps: ['cold', 'freezing'], note: 'Mulled plum, clove and a single amber window light.',
    ...seed(
      { bg: '#eee2e9', surface: '#fbf7fa', primary: '#743f61', accent: '#b97f48' },
      { bg: '#1d131c', surface: '#2b1c29', primary: '#cf9cbd', accent: '#e6b877' },
    ),
  },
  {
    id: 'buttercream', name: 'Buttercream', motif: 'quilt', moods: [4, 5], weathers: ['clear', 'cloudy'], seasons: ['spring', 'summer', 'autumn'],
    phases: ['dawn', 'morning', 'afternoon'], days: 'weekend', temps: ['mild', 'warm'], note: 'Sunlit icing, a patchwork quilt and fresh bread.',
    ...seed(
      { bg: '#f7efd9', surface: '#fffaf0', primary: '#80682a', accent: '#d3a246' },
      { bg: '#201b12', surface: '#2d2618', primary: '#dec17e', accent: '#e9bd70' },
    ),
  },
  {
    id: 'rainy-window', name: 'Rainy Window', motif: 'rain', moods: [2, 3], weathers: ['rain', 'storm', 'cloudy'], seasons: ALL_SEASONS,
    phases: ['morning', 'afternoon', 'dusk', 'night'], days: 'any', temps: ['mild', 'cold'], note: 'Silver raindrops, blue glass and a warm mug nearby.',
    ...seed(
      { bg: '#e2edf0', surface: '#f7fbfc', primary: '#356577', accent: '#6f9399' },
      { bg: '#101b20', surface: '#17272e', primary: '#86bdcc', accent: '#d4ae70' },
    ),
  },
  {
    id: 'snow-quiet', name: 'Snow Quiet', motif: 'snow', moods: [1, 3], weathers: ['snow', 'fog', 'cloudy'], seasons: ['winter'],
    phases: ['dawn', 'morning', 'dusk', 'night'], days: 'any', temps: ['freezing', 'cold'], note: 'Soft snowfall, slate shadows and oatmeal wool.',
    ...seed(
      { bg: '#edf0f2', surface: '#fbfcfd', primary: '#486075', accent: '#a2876a' },
      { bg: '#12171d', surface: '#1b232c', primary: '#b3c6d9', accent: '#d9bf9b' },
    ),
  },
  {
    id: 'sunset-clay', name: 'Sunset Clay', motif: 'ember', moods: [3, 5], weathers: ['clear', 'cloudy'], seasons: ['summer', 'autumn'],
    phases: ['afternoon', 'dusk'], days: 'weekend', temps: ['warm', 'mild'], note: 'Terracotta roof tiles after the heat has gone out of the day.',
    ...seed(
      { bg: '#f6e6db', surface: '#fff8f3', primary: '#9e4d40', accent: '#df8d55' },
      { bg: '#221614', surface: '#321f1b', primary: '#e29b85', accent: '#edb878' },
    ),
  },
  {
    id: 'orchard-plum', name: 'Orchard Plum', motif: 'petal', moods: [3, 4], weathers: ['clear', 'cloudy', 'fog'], seasons: ['summer', 'autumn'],
    phases: ['dawn', 'afternoon', 'dusk'], days: 'any', temps: ['mild', 'warm'], note: 'Ripe fruit, dusty violet leaves and a wicker basket.',
    ...seed(
      { bg: '#f0e4e8', surface: '#fcf8fa', primary: '#6f4564', accent: '#bc8a56' },
      { bg: '#1c141b', surface: '#2a1e29', primary: '#cba1c1', accent: '#ddb57d' },
    ),
  },
  {
    id: 'lake-mist', name: 'Lake Mist', motif: 'wave', moods: [1, 3], weathers: ['fog', 'rain', 'cloudy'], seasons: ['spring', 'autumn'],
    phases: ['dawn', 'morning', 'dusk'], days: 'weekend', temps: ['cold', 'mild'], note: 'Quiet water, reed green and a pale pearly sky.',
    ...seed(
      { bg: '#e6ecec', surface: '#f9fbfb', primary: '#3f6365', accent: '#938464' },
      { bg: '#12191b', surface: '#1c2629', primary: '#8db5b4', accent: '#d1b689' },
    ),
  },
  {
    id: 'honey-wood', name: 'Honey Wood', motif: 'quilt', moods: [3, 5], weathers: ['clear', 'cloudy'], seasons: ALL_SEASONS,
    phases: ['dawn', 'morning', 'afternoon'], days: 'any', temps: ['mild', 'cold', 'warm'], note: 'Oiled oak, beeswax candles and a favourite chair.',
    ...seed(
      { bg: '#f3ebdb', surface: '#fffaf1', primary: '#785635', accent: '#c98f43' },
      { bg: '#1e1812', surface: '#2d241a', primary: '#d7af7c', accent: '#e7b96c' },
    ),
  },
  {
    id: 'midnight-cocoa', name: 'Midnight Cocoa', motif: 'moon', moods: [1, 3], weathers: ['clear', 'snow', 'cloudy'], seasons: ['autumn', 'winter'],
    phases: ['dusk', 'night'], days: 'any', temps: ['cold', 'freezing'], note: 'A dark mug, a wool blanket and the moon behind the curtain.',
    ...seed(
      { bg: '#eae1dc', surface: '#f9f5f2', primary: '#614a40', accent: '#a87857' },
      { bg: '#161110', surface: '#211a18', primary: '#c5a590', accent: '#d6a46e' },
    ),
  },
  {
    id: 'coastal-peach', name: 'Coastal Peach', motif: 'sun', moods: [4, 5], weathers: ['clear', 'cloudy'], seasons: ['spring', 'summer'],
    phases: ['dawn', 'morning', 'afternoon'], days: 'weekend', temps: ['warm', 'mild'], note: 'Salt-bleached shell pink and a bright horizon.',
    ...seed(
      { bg: '#f9e8dc', surface: '#fff9f4', primary: '#a35849', accent: '#dd9a6f' },
      { bg: '#231815', surface: '#33221d', primary: '#e9a993', accent: '#ecc180' },
    ),
  },
  {
    id: 'wildflower', name: 'Wildflower', motif: 'petal', moods: [4, 5], weathers: ['clear', 'cloudy'], seasons: ['spring', 'summer'],
    phases: ['morning', 'afternoon', 'dusk'], days: 'weekend', temps: ['mild', 'warm'], note: 'A fistful of meadow flowers in a jam jar.',
    ...seed(
      { bg: '#f2ecdf', surface: '#fdfbf6', primary: '#5e6a44', accent: '#c68d6d' },
      { bg: '#171a12', surface: '#24271c', primary: '#b7c491', accent: '#dda982' },
    ),
  },
  {
    id: 'starry-cocoa', name: 'Starry Cocoa', motif: 'star', moods: [1, 3], weathers: ['clear', 'cloudy', 'snow'], seasons: ['autumn', 'winter'],
    phases: ['dawn', 'dusk', 'night'], days: 'any', temps: ['freezing', 'cold'], note: 'A clear night sky and a warm drink on the sill.',
    ...seed(
      { bg: '#e8e7e2', surface: '#f9f8f5', primary: '#4c5269', accent: '#9a7d61' },
      { bg: '#101116', surface: '#191c27', primary: '#b0b8d4', accent: '#d2af82' },
    ),
  },
];

interface FamilyArt {
  scene: DynamicSceneKind;
  pattern: DynamicPattern;
  momentNames: [string, string, string, string, string];
}

/** Each world contributes a bespoke illustration plus five fully named themes. */
const FAMILY_ART: Record<string, FamilyArt> = {
  'amber-hearth': {
    scene: 'hearth-kitchen', pattern: 'glow',
    momentNames: ['First Light Griddle', 'Butter & Radio', 'Sunlit Kettle', 'Mulled Window', 'Midnight Embers'],
  },
  'rose-linen': {
    scene: 'rose-window', pattern: 'linen',
    momentNames: ['Dew on Petals', 'Rosewater Morning', 'Pressed Linen', 'Velvet Sunset', 'Moonlit Hem'],
  },
  'sea-glass': {
    scene: 'sea-porthole', pattern: 'waves',
    momentNames: ['Tide at Daybreak', 'Salt & Glass', 'Aqua Afternoon', 'Harbor Glow', 'Night Tide'],
  },
  'lavender-fog': {
    scene: 'fog-attic', pattern: 'mist',
    momentNames: ['Violet Haze', 'Slow Lavender', 'Soft Fog', 'Dusky Lilac', 'Dreaming Violet'],
  },
  'moss-garden': {
    scene: 'greenhouse', pattern: 'leaves',
    momentNames: ['Moss at First Light', 'Garden Dew', 'Greenhouse Noon', 'Leafy Dusk', 'Fern & Moon'],
  },
  'blue-hour': {
    scene: 'observatory', pattern: 'stars',
    momentNames: ['Last Star Fading', 'Cobalt Morning', 'Pale Blue Noon', 'First Lamp', 'Deep Indigo'],
  },
  'apricot-milk': {
    scene: 'breakfast-table', pattern: 'rays',
    momentNames: ['Peach Dawn', 'Jam & Toast', 'Apricot Noon', 'Honeyed Rays', 'Candle Cream'],
  },
  'pine-tea': {
    scene: 'tea-shelf', pattern: 'linen',
    momentNames: ['Steam at Sunrise', 'Pine Breakfast', 'Tea Leaf Afternoon', 'Woodsmoke Dusk', 'Night Needles'],
  },
  'ember-plum': {
    scene: 'reading-nook', pattern: 'bokeh',
    momentNames: ['Plum at Daybreak', 'Orchard Tea', 'Spiced Noon', 'Ember Twilight', 'Velvet Night'],
  },
  buttercream: {
    scene: 'bakery', pattern: 'quilt',
    momentNames: ['Vanilla Dawn', 'Fresh Pastry', 'Icing Light', 'Sugar Sunset', 'Midnight Sponge'],
  },
  'rainy-window': {
    scene: 'rain-window', pattern: 'rain',
    momentNames: ['Mist at Dawn', 'Rain on Glass', 'Cloudburst Noon', 'Grey Drizzle', 'Lamp in the Rain'],
  },
  'snow-quiet': {
    scene: 'snow-cabin', pattern: 'snow',
    momentNames: ['First Snowfall', 'White Morning', 'Quiet Flurries', 'Blue Snow Dusk', 'Lantern & Snow'],
  },
  'sunset-clay': {
    scene: 'clay-balcony', pattern: 'rays',
    momentNames: ['Clay Sunrise', 'Terracotta Morn', 'Sunbaked Tiles', 'Red Horizon', 'Ember Roof'],
  },
  'orchard-plum': {
    scene: 'orchard-bench', pattern: 'leaves',
    momentNames: ['Blossom Dawn', 'Fruit Basket', 'Orchard Shade', 'Plum Dusk', 'Preserves at Night'],
  },
  'lake-mist': {
    scene: 'lake-dock', pattern: 'waves',
    momentNames: ['Misty Shore', 'Still Water', 'Reed & Ripple', 'Pearl Dusk', 'Moon on the Lake'],
  },
  'honey-wood': {
    scene: 'wood-desk', pattern: 'dots',
    momentNames: ['Woodsmoke Dawn', 'Honey Breakfast', 'Warm Oak Noon', 'Amber Desk', 'Lamplight Grain'],
  },
  'midnight-cocoa': {
    scene: 'cocoa-nightstand', pattern: 'bokeh',
    momentNames: ['Cocoa Dawn', 'Soft Blanket', 'Mug of Noon', 'Dark Chocolate', 'Midnight Cocoa'],
  },
  'coastal-peach': {
    scene: 'beach-hut', pattern: 'dots',
    momentNames: ['Peach Horizon', 'Sea Breeze', 'Shells & Sun', 'Coral Dusk', 'Moonlit Sand'],
  },
  wildflower: {
    scene: 'wildflower-jar', pattern: 'leaves',
    momentNames: ['Dewy Meadow', 'Wild Bouquet', 'Petal Noon', 'Golden Blooms', 'Night Blossom'],
  },
  'starry-cocoa': {
    scene: 'rooftop-stars', pattern: 'stars',
    momentNames: ['Fading Stars', 'Morning Sky', 'Daytime Dreamer', 'First Star', 'Starry Cocoa'],
  },
};

const PATTERNS: DynamicPattern[] = ['glow', 'linen', 'waves', 'mist', 'leaves', 'stars', 'rays', 'bokeh', 'quilt', 'rain', 'snow', 'dots'];
const SHAPES: DynamicShape[] = ['soft', 'round', 'square', 'pill'];
const FONTS: DynamicFont[] = ['storybook', 'clean', 'typewriter'];
const FRAMES: DynamicFrame[] = ['paper', 'window', 'quilt', 'pressed', 'postcard'];
const PHASE_FLAVOUR: Record<DynamicPhase, string> = {
  dawn: 'first light', morning: 'fresh morning air', afternoon: 'slow afternoon sun', dusk: 'soft evening glow', night: 'lamplight after dark',
};

export const SCENE_LABELS: Record<DynamicSceneKind, string> = {
  'hearth-kitchen': 'Hearth Kitchen', 'rose-window': 'Rose Window', 'sea-porthole': 'Sea Porthole', 'fog-attic': 'Foggy Attic',
  greenhouse: 'Greenhouse', observatory: 'Observatory', 'breakfast-table': 'Breakfast Table', 'tea-shelf': 'Tea Shelf',
  'reading-nook': 'Reading Nook', bakery: 'Bakery', 'rain-window': 'Rain Window', 'snow-cabin': 'Snow Cabin',
  'clay-balcony': 'Clay Balcony', 'orchard-bench': 'Orchard Bench', 'lake-dock': 'Lake Dock', 'wood-desk': 'Wood Desk',
  'cocoa-nightstand': 'Cocoa Nightstand', 'beach-hut': 'Beach Hut', 'wildflower-jar': 'Wildflower Jar', 'rooftop-stars': 'Rooftop Stars',
};

export const DYNAMIC_SCENES = Object.keys(SCENE_LABELS) as DynamicSceneKind[];

export const PATTERN_LABELS: Record<DynamicPattern, string> = {
  glow: 'Lamplight glow', dots: 'Paper dots', rain: 'Rain glass', leaves: 'Leaf shadow', waves: 'Water lines',
  stars: 'Star field', quilt: 'Patchwork', linen: 'Woven linen', mist: 'Soft mist', bokeh: 'Bokeh lights', rays: 'Window rays', snow: 'Snow specks',
};
export const SHAPE_LABELS: Record<DynamicShape, string> = { soft: 'Soft corners', round: 'Rounded', square: 'Square-cut', pill: 'Pill shaped' };
export const FONT_LABELS: Record<DynamicFont, string> = { storybook: 'Storybook serif', clean: 'Cosy sans', typewriter: 'Typewriter' };
export const FRAME_LABELS: Record<DynamicFrame, string> = { paper: 'Paper', window: 'Window', quilt: 'Quilt', pressed: 'Pressed', postcard: 'Postcard' };

/** All 100 distinct Moodscape themes: 20 illustrated worlds x 5 lighting/design moments. */
export const DYNAMIC_VARIANTS: DynamicVariant[] = DYNAMIC_FAMILIES.flatMap((family, familyIndex) => {
  const art = FAMILY_ART[family.id];
  const basePattern = PATTERNS.indexOf(art.pattern);
  return ALL_PHASES.map((phase, phaseIndex) => ({
    id: `${family.id}-${phase}`,
    name: art.momentNames[phaseIndex],
    familyId: family.id,
    familyName: family.name,
    motif: family.motif,
    phase,
    note: `${family.note.replace(/\.$/, '')}, with ${PHASE_FLAVOUR[phase]}.`,
    scene: art.scene,
    pattern: PATTERNS[(basePattern + phaseIndex * 5 + familyIndex) % PATTERNS.length],
    shape: SHAPES[(familyIndex + phaseIndex * 2) % SHAPES.length],
    font: FONTS[(familyIndex * 2 + phaseIndex) % FONTS.length],
    frame: FRAMES[(familyIndex * 2 + phaseIndex * 3) % FRAMES.length],
    light: derivePalette(family, phase, 'light'),
    dark: derivePalette(family, phase, 'dark'),
  }));
});

export const DYNAMIC_VARIANT_BY_ID: Record<string, DynamicVariant> = Object.fromEntries(DYNAMIC_VARIANTS.map((v) => [v.id, v]));
export const DYNAMIC_FAMILY_BY_ID: Record<string, DynamicFamily> = Object.fromEntries(DYNAMIC_FAMILIES.map((f) => [f.id, f]));

/** Used by the Settings preview grid and tests. */
export const DYNAMIC_THEME_COUNT = DYNAMIC_VARIANTS.length;

/* --------------------------------------------------------------- context helpers */

export function phaseFromHour(hour: number): DynamicPhase {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function seasonFromMonth(month: number): DynamicSeason {
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

export function tempBand(tempC: number | null | undefined): DynamicTemp {
  if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return 'unknown';
  if (tempC <= 0) return 'freezing';
  if (tempC <= 9) return 'cold';
  if (tempC <= 19) return 'mild';
  return 'warm';
}

export function weatherKindFromCode(code: number | null | undefined): DynamicWeather {
  if (typeof code !== 'number' || !Number.isFinite(code)) return 'unknown';
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code === 56 || code === 57) return 'storm';
  if (code >= 51 && code <= 55) return 'rain';
  if (code >= 61 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return 'cloudy';
}

export function dateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeFactors(
  date: Date,
  options: { mood?: number | null; weather?: DynamicWeather | null; tempC?: number | null } = {},
): DynamicFactors {
  const hour = date.getHours();
  const day = date.getDay();
  const rawMood = options.mood;
  const mood = typeof rawMood === 'number' && Number.isFinite(rawMood)
    ? Math.max(1, Math.min(5, Math.round(rawMood)))
    : 3;
  return {
    phase: phaseFromHour(hour),
    weather: options.weather ?? 'unknown',
    mood,
    season: seasonFromMonth(date.getMonth()),
    dayType: day === 0 || day === 6 ? 'weekend' : 'weekday',
    temp: tempBand(options.tempC),
    dateKey: dateKeyLocal(date),
  };
}

function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function weatherAffinity(family: DynamicFamily, weather: DynamicWeather): number {
  if (weather === 'unknown') return 0.5;
  if (family.weathers.includes(weather)) return 4.2;
  if (weather === 'storm' && family.weathers.includes('rain')) return 1.6;
  if (weather === 'fog' && family.weathers.includes('cloudy')) return 1.2;
  if (weather === 'clear' && family.weathers.includes('cloudy')) return 0.8;
  if (weather === 'cloudy' && (family.weathers.includes('clear') || family.weathers.includes('fog'))) return 0.8;
  if (weather === 'rain' && family.weathers.includes('cloudy')) return 0.5;
  return -1.8;
}

function familyScore(family: DynamicFamily, factors: DynamicFactors, variantId: string): number {
  const [lo, hi] = family.moods;
  const moodDistance = factors.mood < lo ? lo - factors.mood : factors.mood > hi ? factors.mood - hi : 0;
  let score = moodDistance === 0 ? 4.0 : Math.max(0, 2.2 - moodDistance * 1.1);
  score += weatherAffinity(family, factors.weather);
  score += family.seasons.includes(factors.season) ? 2.2 : -0.6;
  score += family.days === 'any' ? 0.8 : family.days === factors.dayType ? 1.7 : -0.4;
  score += family.phases.includes(factors.phase) ? 1.8 : 0;
  score += family.temps.includes(factors.temp) ? 1.0 : factors.temp === 'unknown' ? 0.4 : 0;
  // Stable per-day variety: the same context keeps the same theme all day.
  score += hash01(`${factors.dateKey}|${factors.mood}|${factors.weather}|${variantId}`) * 0.75;
  return score;
}

/** Whether a variant still suits the current context closely enough to stay. */
export function variantFits(variant: DynamicVariant, factors: DynamicFactors): boolean {
  const family = DYNAMIC_FAMILY_BY_ID[variant.familyId];
  if (!family) return false;
  if (variant.phase !== factors.phase) return false;
  const [lo, hi] = family.moods;
  if (factors.mood < lo - 1 || factors.mood > hi + 1) return false;
  if (factors.weather !== 'unknown' && weatherAffinity(family, factors.weather) < 0) return false;
  if (!family.seasons.includes(factors.season)) return false;
  return true;
}

/** Pick the best fitting of the 100 variants. Deterministic for a given day + context. */
export function selectDynamicVariant(factors: DynamicFactors, preferred?: DynamicVariant | null): DynamicVariant {
  if (preferred && variantFits(preferred, factors)) return preferred;
  const fitting = DYNAMIC_VARIANTS.filter((variant) => variantFits(variant, factors));
  const phaseMatched = fitting.length > 0
    ? fitting
    : DYNAMIC_VARIANTS.filter((variant) => variant.phase === factors.phase);
  const pool = phaseMatched.length > 0 ? phaseMatched : DYNAMIC_VARIANTS;
  let best = pool[0];
  let bestScore = -Infinity;
  for (const variant of pool) {
    const family = DYNAMIC_FAMILY_BY_ID[variant.familyId];
    const score = familyScore(family, factors, variant.id);
    if (score > bestScore) {
      best = variant;
      bestScore = score;
    }
  }
  return best;
}

/** Human-readable summary of the active context, used in Settings and tooltips. */
export function describeFactors(factors: DynamicFactors): string[] {
  const bits = [PHASE_LABELS[factors.phase], WEATHER_LABELS[factors.weather], SEASON_LABELS[factors.season]];
  if (factors.mood) bits.push(`${MOOD_LABELS[factors.mood] ?? 'Steady'} mood`);
  if (factors.dayType === 'weekend') bits.push('Weekend');
  return bits;
}

/**
 * Turn recent journal-entry summaries into a short chronological mood history.
 * The API returns newest first, so duplicate dates keep their newest entry.
 */
export function recentMoodHistory(
  items: ReadonlyArray<{ mood?: unknown; entryDate?: unknown }>,
  max = 10,
): DynamicMoodPoint[] {
  const limit = Math.max(1, Math.round(max));
  const points: DynamicMoodPoint[] = [];
  const seenDates = new Set<string>();
  for (const item of items) {
    const mood = Number(item?.mood);
    const date = typeof item?.entryDate === 'string' ? item.entryDate.slice(0, 10) : '';
    if (!Number.isInteger(mood) || mood < 1 || mood > 5 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (seenDates.has(date)) continue;
    seenDates.add(date);
    points.push({ date, mood });
    if (points.length >= limit) break;
  }
  return points.reverse();
}

/** All weather kinds that exist, exported for tests and UI selectors. */
export const DYNAMIC_WEATHERS = ALL_WEATHER;
