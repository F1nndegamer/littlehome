export type ThemeChoice = 'light' | 'dark' | 'system';
export type SkinChoice = 'classic' | 'woodland';

const KEY = 'lh-theme';
const SKIN_KEY = 'lh-skin';

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'light' || v === 'system' ? v : 'light';
}

export function getSkin(): SkinChoice {
  const v = localStorage.getItem(SKIN_KEY);
  return v === 'woodland' ? 'woodland' : 'classic';
}

function isDark(choice: ThemeChoice = getTheme()): boolean {
  return choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function syncMetaColor(): void {
  const dark = document.documentElement.dataset.theme === 'dark';
  const skin = document.documentElement.dataset.skin === 'woodland' ? 'woodland' : 'classic';
  const color = skin === 'woodland'
    ? (dark ? '#10170f' : '#f1ead6')
    : (dark ? '#141813' : '#f4f0e4');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = isDark(choice) ? 'dark' : 'light';
  syncMetaColor();
}

export function setTheme(choice: ThemeChoice): void {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
  window.dispatchEvent(new CustomEvent('lh:theme', { detail: choice }));
}

export function applySkin(skin: SkinChoice): void {
  document.documentElement.dataset.skin = skin;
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
