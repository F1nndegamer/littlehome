import { describe, it, expect } from 'vitest';
import {
  DYNAMIC_VARIANTS,
  DYNAMIC_THEME_COUNT,
  DYNAMIC_SCENES,
  phaseFromHour,
  seasonFromMonth,
  tempBand,
  weatherKindFromCode,
  dateKeyLocal,
  makeFactors,
  variantFits,
  selectDynamicVariant,
  recentMoodHistory,
  type DynamicPalette,
} from '../web/src/dynamicCatalog.js';

function luminance(hex: string): number {
  const raw = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(raw.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

function palettePair(variant: (typeof DYNAMIC_VARIANTS)[number]) {
  return [
    ['light', variant.light] as const,
    ['dark', variant.dark] as const,
  ];
}

describe('Moodscape catalogue', () => {
  it('contains exactly 100 complete, uniquely named themes', () => {
    expect(DYNAMIC_THEME_COUNT).toBe(100);
    expect(DYNAMIC_VARIANTS).toHaveLength(100);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.id)).size).toBe(100);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.name)).size).toBe(100);
    const families = new Set(DYNAMIC_VARIANTS.map((v) => v.familyId));
    expect(families.size).toBe(20);
  });

  it('uses 20 scenes and varies pattern, shape, typeface and frame across themes', () => {
    expect(DYNAMIC_SCENES).toHaveLength(20);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.scene)).size).toBe(20);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.pattern)).size).toBe(12);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.shape)).size).toBe(4);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.font)).size).toBe(3);
    expect(new Set(DYNAMIC_VARIANTS.map((v) => v.frame)).size).toBe(5);
  });

  it('is not a palette swap: every theme has a distinct design recipe', () => {
    const recipes = DYNAMIC_VARIANTS.map((v) =>
      [v.familyId, v.phase, v.scene, v.pattern, v.shape, v.font, v.frame].join('|'),
    );
    expect(new Set(recipes).size).toBe(100);

    // Each pair differs in at least one non-colour design piece.
    for (let i = 0; i < DYNAMIC_VARIANTS.length; i += 1) {
      for (let j = i + 1; j < DYNAMIC_VARIANTS.length; j += 1) {
        const a = DYNAMIC_VARIANTS[i];
        const b = DYNAMIC_VARIANTS[j];
        const differences = [a.scene, a.pattern, a.shape, a.font, a.frame].filter(
          (value, index) => value !== [b.scene, b.pattern, b.shape, b.font, b.frame][index],
        ).length;
        expect(differences).toBeGreaterThan(0);
      }
    }
  });

  it('gives every theme a light and dark palette with accessible contrast', () => {
    const hex = /^#[0-9a-f]{6}$/i;
    for (const variant of DYNAMIC_VARIANTS) {
      for (const [mode, palette] of palettePair(variant)) {
        for (const value of Object.values(palette)) expect(value, `${variant.id} ${mode}`).toMatch(hex);
        expect(palette.surface).not.toBe(palette.bg);
        expect(palette.text).not.toBe(palette.bg);
        expect(contrast(palette.text, palette.surface)).toBeGreaterThanOrEqual(mode === 'light' ? 8.4 : 7.9);
        expect(contrast(palette.text, palette.bg)).toBeGreaterThanOrEqual(mode === 'light' ? 8.4 : 7.9);
        expect(contrast(palette.primary, palette.bg)).toBeGreaterThanOrEqual(mode === 'light' ? 4.4 : 4.1);
        expect(contrast(palette.accent, palette.bg)).toBeGreaterThanOrEqual(2.9);
      }
      expect(variant.light.bg).not.toBe(variant.dark.bg);
      expect(variant.note.length).toBeGreaterThan(20);
    }
  });

  it('keeps both light and dark palettes visually distinct from one another', () => {
    const signatures = DYNAMIC_VARIANTS.map((v) =>
      [...Object.values(v.light), ...Object.values(v.dark)].join('|'),
    );
    expect(new Set(signatures).size).toBe(100);
  });

  it('gives every family five moment names and all families a palette pair', () => {
    const byFamily = new Map<string, typeof DYNAMIC_VARIANTS>();
    for (const variant of DYNAMIC_VARIANTS) {
      const list = byFamily.get(variant.familyId) ?? [];
      list.push(variant);
      byFamily.set(variant.familyId, list);
    }
    expect(byFamily.size).toBe(20);
    for (const variants of byFamily.values()) {
      expect(variants).toHaveLength(5);
      expect(new Set(variants.map((v) => v.phase)).size).toBe(5);
      expect(new Set(variants.map((v) => v.name)).size).toBe(5);
    }
  });
});

describe('Moodscape context mapping', () => {
  it('maps local hours to five time-of-day phases', () => {
    expect(phaseFromHour(0)).toBe('night');
    expect(phaseFromHour(4)).toBe('night');
    expect(phaseFromHour(5)).toBe('dawn');
    expect(phaseFromHour(7)).toBe('dawn');
    expect(phaseFromHour(8)).toBe('morning');
    expect(phaseFromHour(11)).toBe('morning');
    expect(phaseFromHour(12)).toBe('afternoon');
    expect(phaseFromHour(16)).toBe('afternoon');
    expect(phaseFromHour(17)).toBe('dusk');
    expect(phaseFromHour(19)).toBe('dusk');
    expect(phaseFromHour(20)).toBe('night');
    expect(phaseFromHour(23)).toBe('night');
  });

  it('maps months to seasons', () => {
    expect([2, 3, 4].map(seasonFromMonth)).toEqual(['spring', 'spring', 'spring']);
    expect([5, 6, 7].map(seasonFromMonth)).toEqual(['summer', 'summer', 'summer']);
    expect([8, 9, 10].map(seasonFromMonth)).toEqual(['autumn', 'autumn', 'autumn']);
    expect([11, 0, 1].map(seasonFromMonth)).toEqual(['winter', 'winter', 'winter']);
  });

  it('maps temperatures and weather codes, including graceful unknown values', () => {
    expect(tempBand(-4)).toBe('freezing');
    expect(tempBand(0)).toBe('freezing');
    expect(tempBand(1)).toBe('cold');
    expect(tempBand(9)).toBe('cold');
    expect(tempBand(10)).toBe('mild');
    expect(tempBand(19)).toBe('mild');
    expect(tempBand(20)).toBe('warm');
    expect(tempBand(null)).toBe('unknown');
    expect(tempBand(Number.NaN)).toBe('unknown');

    expect(weatherKindFromCode(0)).toBe('clear');
    expect(weatherKindFromCode(2)).toBe('cloudy');
    expect(weatherKindFromCode(45)).toBe('fog');
    expect(weatherKindFromCode(48)).toBe('fog');
    expect(weatherKindFromCode(51)).toBe('rain');
    expect(weatherKindFromCode(56)).toBe('storm');
    expect(weatherKindFromCode(57)).toBe('storm');
    expect(weatherKindFromCode(63)).toBe('rain');
    expect(weatherKindFromCode(73)).toBe('snow');
    expect(weatherKindFromCode(81)).toBe('rain');
    expect(weatherKindFromCode(86)).toBe('snow');
    expect(weatherKindFromCode(95)).toBe('storm');
    expect(weatherKindFromCode(99)).toBe('storm');
    expect(weatherKindFromCode(undefined)).toBe('unknown');
    expect(weatherKindFromCode(Number.NaN)).toBe('unknown');
  });

  it('derives factors with clamped mood and local date key', () => {
    const date = new Date(2027, 0, 2, 9, 30); // Saturday local time
    expect(dateKeyLocal(date)).toBe('2027-01-02');
    const factors = makeFactors(date, { mood: 9, weather: 'snow', tempC: -2 });
    expect(factors).toEqual({
      phase: 'morning',
      weather: 'snow',
      mood: 5,
      season: 'winter',
      dayType: 'weekend',
      temp: 'freezing',
      dateKey: '2027-01-02',
    });
    expect(makeFactors(new Date(2027, 0, 4, 14), {}).dayType).toBe('weekday');
    expect(makeFactors(new Date(2027, 0, 4, 14), {}).mood).toBe(3);
    expect(makeFactors(new Date(2027, 0, 4, 14), {}).weather).toBe('unknown');
  });

  it('keeps a fitting theme and selects a fitting replacement when context changes', () => {
    const date = new Date(2027, 0, 2, 9, 30);
    const factors = makeFactors(date, { mood: 3, weather: 'snow', tempC: -2 });
    const first = selectDynamicVariant(factors);
    expect(variantFits(first, factors)).toBe(true);
    expect(selectDynamicVariant(factors)).toBe(first);
    expect(selectDynamicVariant(factors, first)).toBe(first);

    const differentPhase = { ...factors, phase: 'night' as const };
    expect(variantFits(first, differentPhase)).toBe(false);
    const replacement = selectDynamicVariant(differentPhase, first);
    expect(replacement.phase).toBe('night');
    expect(variantFits(replacement, differentPhase)).toBe(true);
  });

  it('adapts selection across different times, moods, weather and seasons', () => {
    const picks = new Set<string>();
    const samples = [
      [new Date(2027, 3, 12, 6), { mood: 1, weather: 'fog' as const, tempC: 4 }],
      [new Date(2027, 3, 12, 9), { mood: 4, weather: 'clear' as const, tempC: 12 }],
      [new Date(2027, 6, 17, 14), { mood: 5, weather: 'clear' as const, tempC: 26 }],
      [new Date(2027, 6, 17, 19), { mood: 3, weather: 'cloudy' as const, tempC: 20 }],
      [new Date(2027, 9, 23, 22), { mood: 2, weather: 'rain' as const, tempC: 8 }],
      [new Date(2027, 11, 18, 16), { mood: 1, weather: 'snow' as const, tempC: -5 }],
      [new Date(2027, 11, 18, 2), { mood: 2, weather: 'storm' as const, tempC: 2 }],
    ] as const;
    for (const [date, options] of samples) {
      const factors = makeFactors(date, options);
      const pick = selectDynamicVariant(factors);
      expect(pick.phase).toBe(factors.phase);
      picks.add(pick.id);
    }
    expect(picks.size).toBeGreaterThanOrEqual(5);
  });

  it('only keeps themes whose family suits the current season, mood and weather', () => {
    const winterNight = makeFactors(new Date(2027, 0, 4, 23), {
      mood: 1,
      weather: 'snow',
      tempC: -4,
    });
    const snowQuiet = DYNAMIC_VARIANTS.find((v) => v.familyId === 'snow-quiet' && v.phase === 'night');
    expect(snowQuiet).toBeDefined();
    expect(variantFits(snowQuiet!, winterNight)).toBe(true);
    expect(variantFits(snowQuiet!, { ...winterNight, season: 'summer' })).toBe(false);
    expect(variantFits(snowQuiet!, { ...winterNight, mood: 5 })).toBe(false);
    expect(variantFits(snowQuiet!, { ...winterNight, weather: 'storm' })).toBe(false);
  });
});


describe('Moodscape mood history', () => {
  it('turns newest-first journal entries into chronological unique-day points', () => {
    const items = [
      { entryDate: '2027-01-08', mood: 5 },
      { entryDate: '2027-01-07', mood: 4 },
      { entryDate: '2027-01-07', mood: 2 },
      { entryDate: '2027-01-06', mood: null },
      { entryDate: 'not-a-date', mood: 3 },
      { entryDate: '2027-01-05', mood: 1 },
      { entryDate: '2027-01-04', mood: 9 },
      { entryDate: '2027-01-03', mood: 3 },
    ];
    expect(recentMoodHistory(items)).toEqual([
      { date: '2027-01-03', mood: 3 },
      { date: '2027-01-05', mood: 1 },
      { date: '2027-01-07', mood: 4 },
      { date: '2027-01-08', mood: 5 },
    ]);
  });

  it('keeps only the most recent unique days up to the requested cap', () => {
    const items = Array.from({ length: 8 }, (_, index) => ({
      entryDate: `2027-01-${String(20 - index).padStart(2, '0')}`,
      mood: (index % 5) + 1,
    }));
    const history = recentMoodHistory(items, 3);
    expect(history).toEqual([
      { date: '2027-01-18', mood: 3 },
      { date: '2027-01-19', mood: 2 },
      { date: '2027-01-20', mood: 1 },
    ]);
  });

  it('returns an empty history when no valid moods exist', () => {
    expect(recentMoodHistory([])).toEqual([]);
    expect(recentMoodHistory([{ entryDate: '2027-01-08', mood: 0 }, { entryDate: '', mood: 4 }])).toEqual([]);
  });
});
