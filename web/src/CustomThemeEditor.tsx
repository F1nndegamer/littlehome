import { useEffect, useState, type CSSProperties } from 'react';
import { Check, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  CUSTOM_FONT_LABELS, CUSTOM_PATTERN_LABELS, DEFAULT_CUSTOM_THEME, contrastRatio, getCustomTheme,
  resetCustomTheme, setCustomTheme, type CustomFont, type CustomPalette, type CustomPattern, type CustomTheme,
} from './theme';

const PALETTE_FIELDS: { key: keyof CustomPalette; label: string; hint: string }[] = [
  { key: 'bg', label: 'Background', hint: 'The page canvas behind everything.' },
  { key: 'surface', label: 'Card surface', hint: 'Cards, panels and the sidebar.' },
  { key: 'text', label: 'Text', hint: 'Headings and body copy.' },
  { key: 'primary', label: 'Primary', hint: 'Buttons, active links and progress.' },
  { key: 'accent', label: 'Accent', hint: 'Highlights, dates and little details.' },
];

const FONTS = Object.keys(CUSTOM_FONT_LABELS) as CustomFont[];
const PATTERNS = Object.keys(CUSTOM_PATTERN_LABELS) as CustomPattern[];

export function CustomThemeEditor() {
  const [custom, setCustom] = useState<CustomTheme>(() => getCustomTheme());
  const [editing, setEditing] = useState<'light' | 'dark'>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));

  useEffect(() => {
    const onCustom = (e: Event) => setCustom((e as CustomEvent<CustomTheme>).detail);
    window.addEventListener('lh:customtheme', onCustom);
    return () => window.removeEventListener('lh:customtheme', onCustom);
  }, []);

  const update = (next: CustomTheme) => {
    setCustom(next);
    setCustomTheme(next);
  };

  const setColor = (key: keyof CustomPalette, value: string) => {
    update({ ...custom, [editing]: { ...custom[editing], [key]: value } });
  };

  const palette = custom[editing];
  const textOnSurface = contrastRatio(palette.text, palette.surface);
  const textOnBg = contrastRatio(palette.text, palette.bg);
  const lowest = Math.min(textOnSurface, textOnBg);
  const contrastOk = lowest >= 4.5;
  const isDefault = JSON.stringify(custom) === JSON.stringify(DEFAULT_CUSTOM_THEME);

  const previewStyle = {
    '--pv-bg': palette.bg,
    '--pv-surface': palette.surface,
    '--pv-text': palette.text,
    '--pv-primary': palette.primary,
    '--pv-accent': palette.accent,
    '--pv-radius': `${custom.radius}px`,
    '--pv-display': custom.font === 'clean' ? "'Karla', sans-serif" : custom.font === 'typewriter' ? 'ui-monospace, monospace' : "'Fraunces', Georgia, serif",
    '--pv-body': custom.font === 'clean' ? "'Karla', sans-serif" : custom.font === 'typewriter' ? 'ui-monospace, monospace' : "'Karla', system-ui, sans-serif",
  } as CSSProperties;

  return (
    <div className="custom-editor">
      <div className="custom-editor-head">
        <div>
          <div className="strong">Your own theme</div>
          <p className="xs muted" style={{ margin: '2px 0 0' }}>Pick every color, the typeface, corner roundness and backdrop pattern. Changes apply live and are saved in this browser.</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => { setCustom(resetCustomTheme()); }} disabled={isDefault}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>

      <div className="custom-palette-tabs" role="tablist" aria-label="Palette to edit">
        {(['light', 'dark'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={editing === mode}
            className={editing === mode ? 'active' : ''}
            onClick={() => setEditing(mode)}
          >
            <span className="swatch-pair" aria-hidden="true">
              <i style={{ background: custom[mode].bg }} />
              <i style={{ background: custom[mode].primary }} />
            </span>
            {mode === 'light' ? 'Light palette' : 'Dark palette'}
          </button>
        ))}
      </div>

      <div className="custom-editor-grid">
        <div className="custom-colors">
          {PALETTE_FIELDS.map((f) => (
            <label key={f.key} className="custom-color-row">
              <span className="custom-color-text">
                <span className="strong">{f.label}</span>
                <span className="xs muted">{f.hint}</span>
              </span>
              <span className="custom-color-input">
                <input
                  type="color"
                  value={palette[f.key]}
                  onChange={(e) => setColor(f.key, e.target.value)}
                  aria-label={`${f.label} color for ${editing} palette`}
                />
                <code>{palette[f.key]}</code>
              </span>
            </label>
          ))}
          <div className={`custom-contrast ${contrastOk ? 'ok' : 'warn'}`} role="status">
            {contrastOk ? <Check size={15} aria-hidden="true" /> : <TriangleAlert size={15} aria-hidden="true" />}
            <span>
              {contrastOk
                ? `Text contrast ${lowest.toFixed(1)}:1 — easy to read.`
                : `Text contrast is ${lowest.toFixed(1)}:1. Aim for 4.5:1 or higher for comfortable reading.`}
            </span>
          </div>
        </div>

        <div className="custom-controls">
          <div className="custom-control-row">
            <label className="label" htmlFor="custom-font">Typeface</label>
            <select id="custom-font" className="select" value={custom.font} onChange={(e) => update({ ...custom, font: e.target.value as CustomFont })}>
              {FONTS.map((f) => <option key={f} value={f}>{CUSTOM_FONT_LABELS[f]}</option>)}
            </select>
          </div>
          <div className="custom-control-row">
            <label className="label" htmlFor="custom-radius">Corner roundness <span className="muted">({custom.radius}px)</span></label>
            <input
              id="custom-radius"
              type="range"
              min={6}
              max={28}
              step={1}
              value={custom.radius}
              onChange={(e) => update({ ...custom, radius: Number(e.target.value) })}
            />
          </div>
          <div className="custom-control-row">
            <label className="label" htmlFor="custom-pattern">Backdrop pattern</label>
            <select id="custom-pattern" className="select" value={custom.pattern} onChange={(e) => update({ ...custom, pattern: e.target.value as CustomPattern })}>
              {PATTERNS.map((p) => <option key={p} value={p}>{CUSTOM_PATTERN_LABELS[p]}</option>)}
            </select>
          </div>

          <div className="custom-mini-preview" style={previewStyle} aria-label={`Preview of your ${editing} palette`}>
            <div className="custom-mini-top">
              <span className="custom-mini-dot" />
              <span className="custom-mini-title">A quiet corner</span>
            </div>
            <div className="custom-mini-card">
              <div className="custom-mini-heading">Good evening, Awen.</div>
              <div className="custom-mini-line" />
              <div className="custom-mini-line short" />
              <div className="custom-mini-actions">
                <span className="custom-mini-btn">Quick capture</span>
                <span className="custom-mini-chip">Today</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
