export type ThemeChoice = 'light' | 'dark' | 'system';
/** Themes that can actually be painted (the value stored in `data-skin`). */
export type ConcreteSkin = 'classic' | 'woodland' | 'rain' | 'forest' | 'hearth' | 'dynamic' | 'custom';
/** What the user picked in Settings. `random` re-rolls on every page load. */
export type SkinChoice = ConcreteSkin | 'random';

export type CustomFont = 'storybook' | 'clean' | 'typewriter';
export type CustomPattern = 'plain' | 'dots' | 'grid' | 'glow' | 'diagonal';

export interface CustomPalette {
  bg: string;
  surface: string;
  text: string;
  primary: string;
  accent: string;
}

export interface CustomTheme {
  light: CustomPalette;
  dark: CustomPalette;
  font: CustomFont;
  radius: number;
  pattern: CustomPattern;
}

const KEY = 'lh-theme';
const SKIN_KEY = 'lh-skin';
const CUSTOM_KEY = 'lh-custom-theme';
const RANDOM_LAST_KEY = 'lh-last-random-skin';

const CONCRETE_SKINS: ConcreteSkin[] = ['classic', 'woodland', 'rain', 'forest', 'hearth', 'dynamic', 'custom'];
/** Random each visit keeps rolling the original six handmade looks. */
const RANDOM_POOL: ConcreteSkin[] = ['classic', 'woodland', 'rain', 'forest', 'hearth', 'custom'];

export const SKIN_NAMES: Record<ConcreteSkin, string> = {
  classic: 'Classic',
  woodland: 'Cozy Woodland',
  rain: 'Cozy Rain',
  forest: 'Forest',
  hearth: 'Hearthside',
  dynamic: 'Moodscape',
  custom: 'Your own theme',
};

export const DEFAULT_CUSTOM_THEME: CustomTheme = {
  light: { bg: '#f4efe2', surface: '#fffdf6', text: '#27322a', primary: '#3d6b4f', accent: '#c58a3e' },
  dark: { bg: '#12161a', surface: '#1a2026', text: '#eef1e6', primary: '#7fb18f', accent: '#e0ad63' },
  font: 'storybook',
  radius: 14,
  pattern: 'dots',
};

export const FONTS: Record<CustomFont, { display: string; body: string; label: string }> = {
  storybook: {
    display: "'Fraunces', Georgia, 'Times New Roman', serif",
    body: "'Karla', system-ui, -apple-system, 'Segoe UI', sans-serif",
    label: 'Storybook serif',
  },
  clean: {
    display: "'Karla', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    body: "'Karla', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    label: 'Clean sans',
  },
  typewriter: {
    display: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
    body: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
    label: 'Typewriter',
  },
};

export const CUSTOM_FONT_LABELS: Record<CustomFont, string> = {
  storybook: FONTS.storybook.label,
  clean: FONTS.clean.label,
  typewriter: FONTS.typewriter.label,
};

export const CUSTOM_PATTERN_LABELS: Record<CustomPattern, string> = {
  plain: 'Plain',
  dots: 'Dots',
  grid: 'Grid',
  glow: 'Soft glow',
  diagonal: 'Diagonal weave',
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function cleanColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_RE.test(value) ? value.toLowerCase() : fallback;
}

function cleanPalette(raw: unknown, fallback: CustomPalette): CustomPalette {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<CustomPalette>;
  return {
    bg: cleanColor(p.bg, fallback.bg),
    surface: cleanColor(p.surface, fallback.surface),
    text: cleanColor(p.text, fallback.text),
    primary: cleanColor(p.primary, fallback.primary),
    accent: cleanColor(p.accent, fallback.accent),
  };
}

function normalizeTheme(raw: unknown): CustomTheme {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CustomTheme>;
  const radius = typeof r.radius === 'number' && Number.isFinite(r.radius) ? Math.min(28, Math.max(6, Math.round(r.radius))) : DEFAULT_CUSTOM_THEME.radius;
  return {
    light: cleanPalette(r.light, DEFAULT_CUSTOM_THEME.light),
    dark: cleanPalette(r.dark, DEFAULT_CUSTOM_THEME.dark),
    font: r.font && r.font in FONTS ? r.font : DEFAULT_CUSTOM_THEME.font,
    radius,
    pattern: r.pattern && r.pattern in CUSTOM_PATTERN_LABELS ? r.pattern : DEFAULT_CUSTOM_THEME.pattern,
  };
}

export function getCustomTheme(): CustomTheme {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return normalizeTheme(DEFAULT_CUSTOM_THEME);
    return normalizeTheme(JSON.parse(raw));
  } catch {
    return normalizeTheme(DEFAULT_CUSTOM_THEME);
  }
}

export function setCustomTheme(next: CustomTheme): void {
  const theme = normalizeTheme(next);
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(theme)); } catch { /* private mode */ }
  if (appliedSkin === 'custom') applyCustomVars(theme);
  syncMetaColor();
  window.dispatchEvent(new CustomEvent('lh:customtheme', { detail: theme }));
}

export function resetCustomTheme(): CustomTheme {
  const theme = normalizeTheme(DEFAULT_CUSTOM_THEME);
  setCustomTheme(theme);
  return theme;
}

/* ------------------------------------------------------------ color maths */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[r, g, b].map((n) => clamp(n).toString(16).padStart(2, '0')).join('')}`;
}

/** Mix two hex colors. `t` = 0 returns a, `t` = 1 returns b. */
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/* ---------------------------------------------------------- custom theme */

const THEME_VAR_KEYS = [
  '--bg', '--bg-deep', '--surface', '--surface-2', '--surface-3', '--border', '--border-strong',
  '--text', '--text-soft', '--muted', '--faint',
  '--forest', '--forest-deep', '--sage', '--sage-soft', '--moss', '--moss-soft', '--wood', '--wood-soft',
  '--clay', '--clay-soft', '--gold', '--gold-soft', '--plum', '--plum-soft', '--stone', '--stone-soft',
  '--primary', '--primary-hover', '--primary-contrast', '--danger', '--danger-soft', '--success', '--warn',
  '--radius-sm', '--radius', '--radius-lg', '--font-display', '--font-body', '--custom-bg-image',
  '--dyn-glow-a', '--dyn-glow-b', '--dyn-shine', '--dyn-wash',
];

function clearThemeVars(): void {
  const style = document.documentElement.style;
  for (const key of THEME_VAR_KEYS) style.removeProperty(key);
}

function customPatternImage(pattern: CustomPattern, p: CustomPalette): string {
  switch (pattern) {
    case 'dots':
      return `radial-gradient(circle at 1px 1px, ${rgba(p.text, 0.10)} 1.2px, transparent 1.6px) 0 0 / 20px 20px`;
    case 'grid':
      return `linear-gradient(${rgba(p.text, 0.06)} 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, ${rgba(p.text, 0.06)} 1px, transparent 1px) 0 0 / 24px 24px`;
    case 'glow':
      return `radial-gradient(900px 460px at 88% -8%, ${rgba(p.accent, 0.24)}, transparent 62%), radial-gradient(760px 420px at 0% 102%, ${rgba(p.primary, 0.18)}, transparent 60%)`;
    case 'diagonal':
      return `repeating-linear-gradient(135deg, ${rgba(p.text, 0.035)} 0 2px, transparent 2px 16px)`;
    case 'plain':
    default:
      return 'none';
  }
}

/** Paint the shared semantic colour tokens used by both custom and dynamic themes. */
function applyPaletteColorVars(p: CustomPalette, dark: boolean, set: (key: string, value: string) => void): void {
  const surface2 = mix(p.surface, p.bg, 0.34);
  const surface3 = mix(p.surface, p.text, dark ? 0.10 : 0.07);
  const border = mix(p.surface, p.text, dark ? 0.20 : 0.15);
  const borderStrong = mix(p.surface, p.text, dark ? 0.36 : 0.29);
  const primaryHover = dark ? mix(p.primary, '#ffffff', 0.16) : mix(p.primary, '#000000', 0.16);
  const forestDeep = dark ? mix(p.primary, '#ffffff', 0.22) : mix(p.primary, '#000000', 0.22);
  const danger = dark ? '#f08d7c' : '#b0402f';
  const success = dark ? '#8ccb95' : '#367a4f';
  const warn = dark ? '#e6b86e' : '#a56c1a';
  const onPrimary = contrastRatio(p.primary, '#fffdf7') >= contrastRatio(p.primary, '#101510') ? '#fffdf7' : '#101510';

  set('--bg', p.bg);
  set('--bg-deep', mix(p.bg, dark ? '#000000' : p.primary, dark ? 0.22 : 0.08));
  set('--surface', p.surface);
  set('--surface-2', surface2);
  set('--surface-3', surface3);
  set('--border', border);
  set('--border-strong', borderStrong);
  set('--text', p.text);
  set('--text-soft', mix(p.text, p.bg, 0.22));
  set('--muted', mix(p.text, p.bg, 0.42));
  set('--faint', mix(p.text, p.bg, 0.56));

  set('--forest', p.primary);
  set('--forest-deep', forestDeep);
  set('--sage', p.accent);
  set('--sage-soft', mix(p.surface, p.accent, dark ? 0.20 : 0.24));
  set('--moss', mix(p.accent, p.primary, 0.25));
  set('--moss-soft', mix(p.surface, p.accent, dark ? 0.16 : 0.18));
  set('--wood', mix(p.accent, p.text, 0.22));
  set('--wood-soft', mix(p.surface, p.accent, dark ? 0.14 : 0.17));
  set('--clay', mix(p.accent, '#b55233', 0.28));
  set('--clay-soft', mix(p.surface, p.accent, dark ? 0.18 : 0.22));
  set('--gold', p.accent);
  set('--gold-soft', mix(p.surface, p.accent, dark ? 0.18 : 0.22));
  set('--plum', mix(p.accent, '#7c5a72', 0.45));
  set('--plum-soft', mix(p.surface, mix(p.accent, '#7c5a72', 0.45), dark ? 0.18 : 0.22));
  set('--stone', mix(p.text, p.bg, 0.45));
  set('--stone-soft', mix(p.surface, p.bg, 0.22));

  set('--primary', p.primary);
  set('--primary-hover', primaryHover);
  set('--primary-contrast', onPrimary);
  set('--danger', danger);
  set('--danger-soft', mix(p.surface, danger, 0.16));
  set('--success', success);
  set('--warn', warn);
}

function applyCustomVars(theme: CustomTheme = getCustomTheme()): void {
  const root = document.documentElement;
  const mode: 'light' | 'dark' = root.dataset.theme === 'dark' ? 'dark' : 'light';
  const dark = mode === 'dark';
  const p = theme[mode];
  const set = (key: string, value: string) => root.style.setProperty(key, value);
  applyPaletteColorVars(p, dark, set);

  const r = theme.radius;
  set('--radius-sm', `${Math.max(4, r - 6)}px`);
  set('--radius', `${r}px`);
  set('--radius-lg', `${r + 6}px`);
  set('--font-display', FONTS[theme.font].display);
  set('--font-body', FONTS[theme.font].body);
  set('--custom-bg-image', customPatternImage(theme.pattern, p));
}

/** Paint one Moodscape palette. Keeps the classic type and corner radii. */
export function applyDynamicPaletteVars(palette: CustomPalette, extras: Record<string, string> = {}): void {
  clearThemeVars();
  const root = document.documentElement;
  const dark = root.dataset.theme === 'dark';
  const set = (key: string, value: string) => root.style.setProperty(key, value);
  applyPaletteColorVars(palette, dark, set);
  for (const [key, value] of Object.entries(extras)) set(key, value);
  syncMetaColor();
}

/* --------------------------------------------------------------- skins */

function isConcreteSkin(value: unknown): value is ConcreteSkin {
  return typeof value === 'string' && (CONCRETE_SKINS as string[]).includes(value);
}

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'light' || v === 'system' ? v : 'light';
}

/** The user's saved selection, including `random`. */
export function getSkin(): SkinChoice {
  const v = localStorage.getItem(SKIN_KEY);
  if (v === 'random') return 'random';
  return isConcreteSkin(v) ? v : 'classic';
}

let appliedSkin: ConcreteSkin = 'classic';

/** The concrete theme currently painted on the page. */
export function getAppliedSkin(): ConcreteSkin {
  return appliedSkin;
}

function isDark(choice: ThemeChoice = getTheme()): boolean {
  return choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function pickRandomSkin(): ConcreteSkin {
  let last: string | null = null;
  try { last = sessionStorage.getItem(RANDOM_LAST_KEY); } catch { /* ignore */ }
  const pool = RANDOM_POOL.filter((s) => s !== last);
  const choices = pool.length ? pool : RANDOM_POOL;
  const pick = choices[Math.floor(Math.random() * choices.length)];
  try { sessionStorage.setItem(RANDOM_LAST_KEY, pick); } catch { /* ignore */ }
  return pick;
}

function resolveSkin(choice: SkinChoice): ConcreteSkin {
  if (choice === 'random') return pickRandomSkin();
  return isConcreteSkin(choice) ? choice : 'classic';
}

function syncMetaColor(): void {
  const fallback = appliedSkin === 'rain'
    ? (document.documentElement.dataset.theme === 'dark' ? '#0e1920' : '#e8eef1')
    : appliedSkin === 'forest'
      ? (document.documentElement.dataset.theme === 'dark' ? '#0c1710' : '#e9f0e0')
      : appliedSkin === 'hearth'
        ? (document.documentElement.dataset.theme === 'dark' ? '#1a1110' : '#f5e6d3')
        : appliedSkin === 'woodland'
        ? (document.documentElement.dataset.theme === 'dark' ? '#10170f' : '#f1ead6')
        : (document.documentElement.dataset.theme === 'dark' ? '#141813' : '#f4f0e4');
  const computed = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const color = /^#[0-9a-fA-F]{3,8}$/.test(computed) || /^rgba?\(/.test(computed) ? computed : fallback;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

let dynamicRepaint: (() => void) | null = null;

/** Moodscape registers its painter here so skin and light/dark changes repaint instantly. */
export function registerDynamicRepaint(painter: () => void): void {
  dynamicRepaint = painter;
  if (appliedSkin === 'dynamic') painter();
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = isDark(choice) ? 'dark' : 'light';
  if (appliedSkin === 'custom') applyCustomVars();
  if (appliedSkin === 'dynamic') dynamicRepaint?.();
  syncMetaColor();
}

export function setTheme(choice: ThemeChoice): void {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
  window.dispatchEvent(new CustomEvent('lh:theme', { detail: choice }));
}

export function applySkin(skin: SkinChoice): void {
  const resolved = resolveSkin(skin);
  appliedSkin = resolved;
  clearThemeVars();
  document.documentElement.dataset.skin = resolved;
  if (resolved === 'custom') applyCustomVars();
  if (resolved === 'dynamic') dynamicRepaint?.();
  syncMetaColor();
}

export function setSkin(skin: SkinChoice): void {
  localStorage.setItem(SKIN_KEY, skin);
  applySkin(skin);
  window.dispatchEvent(new CustomEvent('lh:skin', { detail: skin }));
}

export function initTheme(): void {
  applyTheme(getTheme());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getTheme() === 'system') applyTheme('system');
  });
}

export function initSkin(): void {
  applySkin(getSkin());
}
