/**
 * Moodscape visuals: one bespoke illustrated scene per world, plus the
 * ambient backdrop, sidebar card and the Settings controls for the dynamic
 * theme. Everything is driven by the live DynamicStatus from dynamicTheme.ts.
 */
import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  clearDynamicWeatherPlace,
  getDynamicStatus,
  setDynamicMood,
  setDynamicSyncEnabled,
  setDynamicWeatherCity,
  useDynamicPreciseLocation,
  type DynamicStatus,
} from './dynamicTheme';
import {
  DYNAMIC_VARIANTS,
  FRAME_LABELS,
  PATTERN_LABELS,
  PHASE_LABELS,
  SCENE_LABELS,
  SHAPE_LABELS,
  mixColor,
  type DynamicPhase,
  type DynamicVariant,
} from './dynamicCatalog';
import { FONTS } from './theme';
import { MoodPicker } from './ui';

export function useDynamicStatus(): DynamicStatus {
  const [status, setStatus] = useState<DynamicStatus>(() => getDynamicStatus());
  useEffect(() => {
    const update = () => setStatus(getDynamicStatus());
    window.addEventListener('lh:dynamic', update);
    window.addEventListener('lh:skin', update);
    window.addEventListener('lh:theme', update);
    return () => {
      window.removeEventListener('lh:dynamic', update);
      window.removeEventListener('lh:skin', update);
      window.removeEventListener('lh:theme', update);
    };
  }, []);
  return status;
}

/** Keeps journal mood + weather in sync only while signed in. */
export function useDynamicSync(authenticated: boolean): void {
  useEffect(() => {
    setDynamicSyncEnabled(authenticated);
    return () => setDynamicSyncEnabled(false);
  }, [authenticated]);
}

/* --------------------------------------------------------------- palette helpers */

interface SceneColors {
  p: DynamicStatus['palette'];
  phase: DynamicStatus['phase'];
  night: boolean;
  dark: boolean;
  skyTop: string;
  skyMid: string;
  skyLow: string;
  hillBack: string;
  hillFront: string;
  wood: string;
  woodDark: string;
  cream: string;
  line: string;
  glow: string;
  shine: string;
  leaf: string;
  tile: string;
}

function sceneColorsFor(
  p: DynamicStatus['palette'],
  phase: DynamicStatus['phase'],
  mode: 'light' | 'dark',
): SceneColors {
  const night = phase === 'night';
  const dark = mode === 'dark';
  return {
    p,
    phase,
    night,
    dark,
    skyTop: mixColor(p.bg, night ? p.primary : p.accent, night ? 0.38 : 0.16),
    skyMid: mixColor(p.bg, p.surface, 0.45),
    skyLow: mixColor(p.surface, p.bg, dark ? 0.1 : 0.22),
    hillBack: mixColor(p.bg, p.primary, dark ? 0.55 : 0.3),
    hillFront: mixColor(p.bg, p.primary, dark ? 0.78 : 0.52),
    wood: mixColor(p.accent, p.bg, dark ? 0.28 : 0.18),
    woodDark: mixColor(p.accent, p.bg, dark ? 0.58 : 0.46),
    cream: mixColor(p.surface, '#ffffff', 0.18),
    line: mixColor(p.text, p.bg, 0.35),
    glow: p.accent,
    shine: mixColor(p.accent, '#ffffff', 0.5),
    leaf: mixColor(p.primary, p.accent, 0.3),
    tile: mixColor(p.bg, p.surface, 0.5),
  };
}

function sceneColors(status: DynamicStatus): SceneColors {
  return sceneColorsFor(status.palette, status.phase, status.mode);
}

function Stars({ c, count = 12 }: { c: SceneColors; count?: number }) {
  const pts = [
    [22, 24], [48, 46], [72, 16], [98, 38], [126, 22], [154, 48], [180, 18], [206, 38],
    [238, 20], [268, 40], [302, 18], [334, 42], [316, 66], [42, 70], [140, 70], [252, 66],
  ].slice(0, count);
  return (
    <g fill={c.cream} opacity={c.night ? 0.9 : 0.35}>
      {pts.map(([x, y], i) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={i % 3 === 0 ? 1.7 : 1} />
          {i % 4 === 0 && <path d={`M${x - 3.5} ${y} H${x + 3.5} M${x} ${y - 3.5} V${y + 3.5}`} stroke={c.cream} strokeWidth="0.7" opacity="0.6" />}
        </g>
      ))}
    </g>
  );
}

function SunOrMoon({ c, x = 286, y }: { c: SceneColors; x?: number; y?: number }) {
  const cy = y ?? (c.phase === 'dawn' ? 108 : c.phase === 'dusk' ? 102 : c.phase === 'night' ? 54 : c.phase === 'morning' ? 58 : 44);
  if (c.night) {
    return (
      <g>
        <circle cx={x} cy={cy} r={30} fill={c.cream} opacity="0.12" />
        <circle cx={x} cy={cy} r={18} fill={c.cream} opacity="0.95" />
        <circle cx={x + 7} cy={cy - 4} r={15} fill={c.skyTop} />
      </g>
    );
  }
  return (
    <g>
      <circle cx={x} cy={cy} r={34} fill={c.glow} opacity="0.14" />
      <circle cx={x} cy={cy} r={21} fill={c.glow} opacity="0.2" />
      <circle cx={x} cy={cy} r={13} fill={c.shine} />
      {[0, 45, 90, 135].map((deg) => (
        <line
          key={deg}
          x1={x + Math.cos((deg * Math.PI) / 180) * 20}
          y1={cy + Math.sin((deg * Math.PI) / 180) * 20}
          x2={x + Math.cos((deg * Math.PI) / 180) * 27}
          y2={cy + Math.sin((deg * Math.PI) / 180) * 27}
          stroke={c.glow}
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.6"
        />
      ))}
    </g>
  );
}

function Steam({ x, y, color = 'var(--dyn-steam, currentColor)' }: { x: number; y: number; color?: string }) {
  return (
    <g fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" opacity="0.55">
      <path d={`M${x - 5} ${y} C ${x - 9} ${y - 8}, ${x - 1} ${y - 12}, ${x - 5} ${y - 21}`} />
      <path d={`M${x + 3} ${y - 2} C ${x} ${y - 10}, ${x + 8} ${y - 14}, ${x + 3} ${y - 24}`} />
    </g>
  );
}

function Plant({ x, y, s = 1, c }: { x: number; y: number; s?: number; c: SceneColors }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-8 0 H8 L6 14 H-6 Z" fill={c.wood} />
      <rect x="-10" y="-3" width="20" height="5" rx="2" fill={c.woodDark} />
      <path d="M0 -2 C -2 -14, -10 -16, -12 -24 C -5 -22, -1 -14, 0 -6" fill={c.leaf} />
      <path d="M0 -2 C 2 -16, 10 -18, 12 -28 C 5 -25, 0 -16, 0 -6" fill={c.p.primary} />
      <path d="M0 -3 C 1 -16, 1 -22, 0 -30" stroke={c.woodDark} strokeWidth="1.4" fill="none" />
    </g>
  );
}

function Foliage({ x, y, s = 1, c }: { x: number; y: number; s?: number; c: SceneColors }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={c.leaf}>
      <ellipse cx="-8" cy="-6" rx="9" ry="4" transform="rotate(-36 -8 -6)" />
      <ellipse cx="8" cy="-10" rx="9" ry="4" transform="rotate(32 8 -10)" />
      <ellipse cx="2" cy="-22" rx="7" ry="3.5" transform="rotate(12 2 -22)" />
      <path d="M0 0 C -1 -8, 1 -16, 2 -26" stroke={c.woodDark} strokeWidth="1.5" fill="none" />
    </g>
  );
}

/* --------------------------------------------------------------- 20 scenes */

function SceneArt({ kind, c }: { kind: DynamicStatus['scene']; c: SceneColors }): ReactNode {
  const { p, cream, wood, woodDark, line, glow, shine, hillBack, hillFront, leaf, tile } = c;

  switch (kind) {
    case 'hearth-kitchen':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="0" y="0" width="360" height="94" fill={p.surface} opacity="0.7" />
          {[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((col) => (
            <rect key={`${r}-${col}`} x={col * 46 + (r % 2 ? 20 : 0) - 10} y={76 + r * 0} width="34" height="14" rx="2" fill={tile} opacity="0.55" />
          )))}
          <rect x="26" y="52" width="308" height="8" rx="3" fill={woodDark} />
          {[48, 92, 140, 250, 300].map((x, i) => (
            <g key={x}>
              <rect x={x - 12} y={i % 2 ? 26 : 18} width="24" height={i % 2 ? 26 : 34} rx="5" fill={i % 2 ? p.primary : p.accent} opacity="0.85" />
              <rect x={x - 14} y={i % 2 ? 22 : 14} width="28" height="5" rx="2" fill={woodDark} />
            </g>
          ))}
          <circle cx="52" cy="86" r="12" fill={woodDark} />
          <circle cx="52" cy="86" r="6" fill={p.bg} />
          <rect x="44" y="74" width="16" height="4" rx="2" fill={woodDark} />
          <circle cx="86" cy="88" r="10" fill={p.primary} />
          <rect x="78" y="76" width="16" height="4" rx="2" fill={woodDark} />
          <path d="M180 0 V28" stroke={woodDark} strokeWidth="2" />
          <path d="M164 28 H196 L206 48 H154 Z" fill={p.accent} />
          <circle cx="180" cy="56" r="22" fill={glow} opacity="0.14" />
          <rect x="34" y="156" width="292" height="72" rx="14" fill={woodDark} />
          <rect x="44" y="146" width="272" height="14" rx="5" fill={wood} />
          <rect x="62" y="174" width="118" height="42" rx="8" fill={p.bg} opacity="0.88" />
          <rect x="74" y="184" width="94" height="24" rx="5" fill={p.surface} opacity="0.5" />
          <circle cx="232" cy="184" r="9" fill={wood} />
          <circle cx="278" cy="184" r="9" fill={wood} />
          <path d="M112 130 C 122 118, 148 118, 158 130 L 166 152 H 104 Z" fill={p.primary} />
          <path d="M116 128 L 108 114 H 118" stroke={p.primary} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M136 118 C 136 106, 160 106, 160 118" stroke={woodDark} strokeWidth="4" fill="none" />
          <ellipse cx="136" cy="128" rx="22" ry="4" fill={shine} opacity="0.55" />
          <Steam x={136} y={102} color={cream} />
          <ellipse cx="244" cy="143" rx="34" ry="8" fill={wood} />
          <ellipse cx="234" cy="139" rx="18" ry="5" fill={p.accent} />
          <ellipse cx="254" cy="137" rx="16" ry="5" fill={shine} opacity="0.8" />
          <rect x="204" y="110" width="8" height="30" rx="4" fill={p.accent} />
          <path d="M204 126 H188" stroke={p.accent} strokeWidth="6" strokeLinecap="round" />
        </>
      );

    case 'rose-window':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <path d="M92 196 V92 C 92 34, 268 34, 268 92 V196 Z" fill={`url(#sky)`} />
          <path d="M92 196 V92 C 92 34, 268 34, 268 92 V196" fill="none" stroke={woodDark} strokeWidth="12" />
          <path d="M180 42 V196 M92 124 H268 M112 76 C 160 96, 200 96, 248 76" stroke={woodDark} strokeWidth="5" fill="none" />
          <path d="M92 148 C 140 126, 214 126, 268 150 V196 H92 Z" fill={hillBack} opacity="0.85" />
          <path d="M92 170 C 150 152, 216 158, 268 170 V196 H92 Z" fill={hillFront} opacity="0.9" />
          <SunOrMoon c={c} x={222} y={84} />
          <rect x="82" y="194" width="196" height="12" rx="5" fill={wood} />
          <path d="M96 196 C 80 142, 96 92, 122 52" stroke={leaf} strokeWidth="3.5" fill="none" />
          <path d="M264 196 C 282 148, 268 96, 246 56" stroke={leaf} strokeWidth="3.5" fill="none" />
          {[[100, 112], [112, 82], [126, 64], [262, 118], [252, 88], [238, 66]].map(([x, y], i) => (
            <g key={`${x}-${y}`}>
              <ellipse cx={x} cy={y} rx="8" ry="4" fill={leaf} transform={`rotate(${i % 2 ? 34 : -32} ${x} ${y})`} />
              <circle cx={x + 6} cy={y - 6} r="6.5" fill={p.accent} />
              <circle cx={x + 6} cy={y - 6} r="2.6" fill={shine} />
            </g>
          ))}
          <path d="M286 196 C 280 186, 282 178, 286 172 H 316 C 320 178, 322 186, 316 196 Z" fill={cream} stroke={line} strokeWidth="1.4" />
          <path d="M301 174 V148 M301 164 C 290 160, 288 150, 288 144 C 296 146, 301 154, 301 162 M301 168 C 312 164, 314 154, 314 148 C 306 150, 301 158, 301 164" stroke={leaf} strokeWidth="2.4" fill="none" />
          <circle cx="301" cy="140" r="9" fill={p.accent} />
          <circle cx="288" cy="150" r="7" fill={p.primary} />
          <circle cx="313" cy="152" r="7" fill={shine} opacity="0.8" />
          <ellipse cx="180" cy="220" rx="112" ry="9" fill={p.accent} opacity="0.08" />
        </>
      );

    case 'sea-porthole':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <path d="M0 0 H360 V240 H0 Z" fill={p.surface} opacity="0.5" />
          <circle cx="180" cy="112" r="98" fill={woodDark} />
          <circle cx="180" cy="112" r="86" fill="none" stroke={wood} strokeWidth="6" />
          <circle cx="180" cy="112" r="83" fill={`url(#sky)`} />
          <path d="M97 130 C 132 118, 228 118, 263 130 V196 H97 Z" fill={p.primary} opacity={c.night ? 0.55 : 0.35} />
          <path d="M97 146 C 136 132, 224 132, 263 146 V196 H97 Z" fill={p.primary} opacity="0.65" />
          <path d="M100 158 Q 118 150 136 158 T 172 158 T 208 158 T 244 158 T 262 158 V196 H100 Z" fill={p.accent} opacity="0.45" />
          <path d="M100 174 Q 122 164 144 174 T 188 174 T 232 174 T 262 174 V196 H100 Z" fill={p.accent} opacity="0.6" />
          <SunOrMoon c={c} x={230} y={78} />
          <g>
            <path d="M172 104 L188 104 L182 156 H164 Z" fill={cream} />
            <path d="M182 104 L160 148 H182 Z" fill={p.accent} />
            <path d="M188 104 L206 146 H188 Z" fill={shine} opacity="0.85" />
            <path d="M158 156 H196 L190 164 H164 Z" fill={woodDark} />
          </g>
          <path d="M136 74 Q 142 68 148 74 M 128 86 Q 134 80 140 86" stroke={cream} strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.75" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const r = 93;
            const x = 180 + Math.cos((deg * Math.PI) / 180) * r;
            const y = 112 + Math.sin((deg * Math.PI) / 180) * r;
            return <circle key={deg} cx={x} cy={y} r="3" fill={wood} opacity="0.9" />;
          })}
          <path d="M32 196 C 54 178, 82 184, 98 200 M 328 196 C 306 178, 278 184, 262 200" stroke={woodDark} strokeWidth="9" fill="none" strokeLinecap="round" />
          <circle cx="52" cy="52" r="4" fill={p.accent} opacity="0.8" />
          <circle cx="316" cy="66" r="5" fill={p.primary} opacity="0.7" />
          <path d="M298 178 C 304 162, 326 162, 332 178 C 326 186, 304 186, 298 178 Z" fill={cream} stroke={line} strokeWidth="1.2" />
          <path d="M304 178 Q 315 172 326 178 M 310 174 V 182 M 318 172 V 183" stroke={line} strokeWidth="1" fill="none" opacity="0.6" />
        </>
      );

    case 'fog-attic':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <path d="M0 0 L180 14 L360 0 V26 L180 44 L0 26 Z" fill={woodDark} />
          <path d="M0 48 L180 58 L360 48 V240 H0 Z" fill={p.surface} opacity="0.45" />
          <path d="M36 0 L 78 240 H 62 L 22 0 Z" fill={wood} opacity="0.85" />
          <path d="M324 0 L 282 240 H 298 L 338 0 Z" fill={wood} opacity="0.85" />
          <circle cx="180" cy="92" r="54" fill={woodDark} />
          <circle cx="180" cy="92" r="46" fill={`url(#sky)`} />
          <path d="M134 108 Q 158 88 180 102 T 226 104 V138 H134 Z" fill={hillBack} opacity="0.85" />
          <ellipse cx="166" cy="108" rx="42" ry="10" fill={cream} opacity="0.35" />
          <ellipse cx="202" cy="88" rx="34" ry="8" fill={cream} opacity="0.28" />
          <SunOrMoon c={c} x={206} y={68} />
          <path d="M180 46 V138 M134 92 H226" stroke={woodDark} strokeWidth="4" />
          <rect x="44" y="182" width="268" height="58" rx="10" fill={woodDark} opacity="0.65" />
          <rect x="52" y="150" width="74" height="46" rx="6" fill={wood} />
          <rect x="52" y="150" width="74" height="10" rx="4" fill={woodDark} />
          <circle cx="89" cy="174" r="6" fill={p.accent} />
          <path d="M240 176 L 250 138 H 286 L 270 176 Z" fill={p.surface} stroke={line} strokeWidth="1.3" />
          <path d="M268 136 H 294 L 282 112 Z" fill={p.accent} />
          <circle cx="280" cy="146" r="30" fill={glow} opacity="0.16" />
          <rect x="250" y="176" width="22" height="4" rx="2" fill={wood} />
          <rect x="154" y="174" width="70" height="10" rx="2" fill={p.primary} />
          <rect x="160" y="164" width="58" height="10" rx="2" fill={p.accent} />
          <rect x="166" y="154" width="46" height="10" rx="2" fill={p.primary} opacity="0.75" />
          <path d="M310 204 C 334 188, 344 204, 328 216 C 344 228, 324 240, 310 228 Z" fill={leaf} opacity="0.6" />
        </>
      );

    case 'greenhouse':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <path d="M20 42 L180 4 L340 42 V240 H20 Z" fill={p.bg} opacity="0.3" />
          <path d="M20 42 L180 4 L340 42 M180 4 V240 M20 42 H340 M72 26 V240 M288 26 V240 M20 124 H340" stroke={woodDark} strokeWidth="4" fill="none" opacity="0.9" />
          <path d="M20 164 H340 M20 206 H340" stroke={woodDark} strokeWidth="8" />
          <SunOrMoon c={c} x={294} y={54} />
          {[48, 96, 144, 196, 244, 296].map((x, i) => (
            <g key={x}>
              <rect x={x - 10} y={146 + (i % 2) * 42} width="20" height="18" rx="3" fill={i % 2 ? p.accent : wood} />
              <rect x={x - 12} y={143 + (i % 2) * 42} width="24" height="5" rx="2" fill={woodDark} />
              <Foliage x={x} y={143 + (i % 2) * 42} s={i % 3 === 0 ? 0.9 : 0.7} c={c} />
            </g>
          ))}
          {[70, 180, 290].map((x, i) => (
            <g key={x}>
              <path d={`M${x} 30 V${54 + i * 10}`} stroke={woodDark} strokeWidth="1.4" />
              <path d={`M${x - 12} ${66 + i * 10} H${x + 12} L${x + 8} ${82 + i * 10} H${x - 8} Z`} fill={p.accent} opacity="0.85" />
              <path d={`M${x - 8} ${82 + i * 10} C ${x - 18} ${102 + i * 10}, ${x} ${108 + i * 10}, ${x - 10} ${124 + i * 10} M${x + 5} ${82 + i * 10} C ${x + 16} ${100 + i * 10}, ${x + 2} ${112 + i * 10}, ${x + 14} ${126 + i * 10}`} stroke={leaf} strokeWidth="2.4" fill="none" />
            </g>
          ))}
          <g transform="translate(268 198)">
            <path d="M-16 0 H14 V22 H-16 Z" fill={p.primary} />
            <path d="M14 4 H26 C 36 4, 36 18, 26 18 H14" stroke={p.primary} strokeWidth="6" fill="none" />
            <path d="M-16 2 C -34 -10, -42 2, -32 12" stroke={p.primary} strokeWidth="4" fill="none" strokeLinecap="round" />
            <circle cx="-34" cy="14" r="2" fill={p.accent} opacity="0.8" />
          </g>
        </>
      );

    case 'observatory':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <Stars c={c} count={16} />
          <SunOrMoon c={c} x={64} y={52} />
          <path d="M96 148 C 96 88, 264 88, 264 148 Z" fill={p.surface} />
          <path d="M96 148 C 96 88, 264 88, 264 148" stroke={woodDark} strokeWidth="5" fill="none" />
          <path d="M180 92 V148 M132 148 C 132 108, 154 98, 180 96 M228 148 C 228 108, 206 98, 180 96" stroke={line} strokeWidth="2" fill="none" opacity="0.45" />
          <rect x="150" y="92" width="60" height="18" rx="9" fill={woodDark} />
          <rect x="0" y="148" width="360" height="92" fill={p.bg} />
          <rect x="0" y="148" width="360" height="10" fill={woodDark} opacity="0.5" />
          <g transform="rotate(-26 198 130)">
            <rect x="148" y="110" width="118" height="28" rx="14" fill={p.primary} />
            <rect x="256" y="104" width="24" height="40" rx="8" fill={p.accent} />
            <rect x="142" y="116" width="18" height="16" rx="5" fill={woodDark} />
            <ellipse cx="171" cy="124" rx="4" ry="14" fill={shine} opacity="0.8" />
          </g>
          <path d="M198 148 L 176 226 M 198 148 L 224 226 M 198 148 L 200 228" stroke={woodDark} strokeWidth="6" strokeLinecap="round" />
          <circle cx="198" cy="148" r="8" fill={wood} />
          <rect x="48" y="196" width="76" height="42" rx="5" fill={cream} />
          <path d="M58 208 H114 M58 218 H100 M58 228 H108" stroke={line} strokeWidth="1.6" opacity="0.55" />
          <path d="M126 204 C 140 198, 144 216, 130 214" stroke={woodDark} strokeWidth="3" fill="none" />
          <circle cx="310" cy="62" r="2.2" fill={p.accent} />
          <path d="M304 92 L 318 84 M 308 74 L 320 98" stroke={p.accent} strokeWidth="1.5" opacity="0.75" />
        </>
      );

    case 'breakfast-table':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="194" y="22" width="132" height="112" rx="10" fill={`url(#sky)`} stroke={woodDark} strokeWidth="6" />
          <path d="M260 22 V134 M194 78 H326" stroke={woodDark} strokeWidth="4" />
          <path d="M194 24 H114 L64 162 H194 Z" fill={shine} opacity="0.1" />
          <path d="M260 134 L 294 176 H 230 Z" fill={shine} opacity="0.1" />
          <SunOrMoon c={c} x={292} y={52} />
          <path d="M0 176 H360 V240 H0 Z" fill={wood} />
          <path d="M0 176 H360 V188 H0 Z" fill={woodDark} opacity="0.35" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <path key={i} d={`M${i * 42 - 8} 188 L ${i * 42 + 12} 240`} stroke={p.accent} strokeWidth="5" opacity="0.2" />
          ))}
          <g transform="translate(204 168)">
            <ellipse cx="0" cy="10" rx="48" ry="13" fill={cream} />
            <ellipse cx="0" cy="6" rx="42" ry="9" fill={p.surface} />
            <path d="M-16 -6 C -16 -24, 16 -24, 16 -6 L 12 8 H -12 Z" fill={p.accent} />
            <path d="M23 2 C 38 2, 38 -12, 24 -12" stroke={p.primary} strokeWidth="4" fill="none" />
            <circle cx="0" cy="-22" r="4" fill={woodDark} />
            <Steam x={0} y={-28} color={cream} />
          </g>
          <g transform="translate(72 174)">
            <ellipse cx="0" cy="8" rx="42" ry="11" fill={cream} />
            <rect x="-24" y="-8" width="24" height="16" rx="4" fill={p.primary} />
            <path d="M-20 -8 C -20 -18, -4 -18, -4 -8 Z" fill={shine} />
            <ellipse cx="17" cy="-4" rx="12" ry="7" fill={p.accent} />
            <circle cx="17" cy="-8" r="4" fill={cream} />
          </g>
          <g transform="translate(300 176)">
            <ellipse cx="0" cy="6" rx="16" ry="6" fill={cream} />
            <rect x="-7" y="0" width="14" height="8" rx="2" fill={p.accent} />
            <path d="M0 0 V-16" stroke={woodDark} strokeWidth="2" />
            <path d="M0 -16 C 8 -18, 8 -10, 0 -12" fill={p.primary} opacity="0.7" />
          </g>
          <path d="M34 46 C 44 34, 58 34, 68 46 M 48 60 C 56 52, 68 52, 76 60" stroke={p.accent} strokeWidth="2" fill="none" opacity="0.5" />
        </>
      );

    case 'tea-shelf':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="0" y="0" width="360" height="240" fill={p.surface} opacity="0.32" />
          <path d="M0 28 Q 90 62 180 28 T 360 28" stroke={woodDark} strokeWidth="2" fill="none" />
          {[28, 76, 128, 184, 236, 292, 336].map((x, i) => (
            <g key={x}>
              <path d={`M${x} ${28 + Math.sin((x / 360) * Math.PI) * 16}`} stroke={woodDark} strokeWidth="1.2" />
              <circle cx={x} cy={38 + Math.sin((x / 360) * Math.PI) * 16} r="5" fill={i % 2 ? glow : p.primary} opacity="0.85" />
            </g>
          ))}
          {[82, 146, 202].map((y) => (
            <g key={y}>
              <rect x="26" y={y} width="308" height="9" rx="3" fill={woodDark} />
              <rect x="38" y={y + 9} width="10" height="10" fill={wood} opacity="0.7" />
              <rect x="312" y={y + 9} width="10" height="10" fill={wood} opacity="0.7" />
            </g>
          ))}
          <g transform="translate(84 66)">
            <ellipse cx="0" cy="14" rx="32" ry="7" fill={p.accent} opacity="0.86" />
            <path d="M-22 14 C -22 -10, 22 -10, 22 14 Z" fill={p.primary} />
            <circle cx="0" cy="-10" r="5" fill={woodDark} />
            <path d="M22 0 C 36 0, 36 12, 22 10" stroke={p.primary} strokeWidth="4" fill="none" />
            <PathSpout color={p.primary} />
          </g>
          {[146, 190, 236, 282].map((x, i) => (
            <g key={x} transform={`translate(${x} 70)`}>
              <rect x="-14" y="-14" width="28" height="18" rx="4" fill={i % 2 ? p.accent : p.primary} opacity="0.9" />
              <rect x="-16" y="-18" width="32" height="5" rx="2" fill={woodDark} />
              <circle cx="0" cy="-2" r="4" fill={cream} opacity="0.7" />
            </g>
          ))}
          <g transform="translate(68 128)">
            <rect x="-20" y="-14" width="40" height="30" rx="7" fill={cream} stroke={line} strokeWidth="1.2" />
            <path d="M20 -4 C 34 -4, 34 10, 20 8" stroke={cream} strokeWidth="5" fill="none" />
            <circle cx="0" cy="0" r="9" fill={p.accent} opacity="0.6" />
            <Steam x={0} y={-18} color={cream} />
          </g>
          {[142, 182, 222].map((x, i) => (
            <g key={x} transform={`translate(${x} 130)`}>
              <rect x="-11" y="-20" width="22" height="32" rx="4" fill={i === 1 ? p.primary : p.accent} opacity="0.86" />
              <rect x="-13" y="-24" width="26" height="5" rx="2" fill={woodDark} />
              <circle cx="0" cy="-4" r="3.5" fill={cream} opacity="0.7" />
            </g>
          ))}
          <g transform="translate(280 130)">
            <path d="M-24 18 H24 L18 -12 H-18 Z" fill={p.primary} opacity="0.8" />
            <Foliage x={-6} y={-8} s={1.2} c={c} />
            <Foliage x={10} y={-4} s={0.95} c={c} />
          </g>
          <g transform="translate(118 188)">
            <ellipse cx="0" cy="8" rx="58" ry="10" fill={cream} />
            <ellipse cx="0" cy="4" rx="50" ry="7" fill={p.surface} />
            <path d="M-26 0 C -26 -14, -6 -14, -6 0 Z" fill={p.accent} />
            <path d="M-2 0 C -2 -14, 18 -14, 18 0 Z" fill={p.primary} />
            <path d="M22 0 C 22 -10, 38 -10, 38 0 Z" fill={p.accent} opacity="0.7" />
          </g>
          <Plant x={292} y={184} s={1.15} c={c} />
          <ellipse cx="180" cy="232" rx="118" ry="8" fill={woodDark} opacity="0.16" />
        </>
      );

    case 'reading-nook':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="218" y="20" width="112" height="106" rx="8" fill={`url(#sky)`} stroke={woodDark} strokeWidth="6" />
          <path d="M274 20 V126 M218 72 H330" stroke={woodDark} strokeWidth="4" />
          <path d="M218 20 C 242 36, 242 94, 214 136 L 192 136 C 210 90, 210 44, 198 20 Z" fill={p.accent} opacity="0.6" />
          <path d="M330 20 C 306 36, 306 94, 334 136 L 350 136 C 334 90, 334 44, 344 20 Z" fill={p.accent} opacity="0.6" />
          <SunOrMoon c={c} x={290} y={54} />
          <rect x="18" y="24" width="138" height="166" rx="5" fill={woodDark} />
          {[52, 90, 128, 166].map((y) => (
            <g key={y}>
              <rect x="26" y={y} width="122" height="6" fill={wood} />
              {[34, 50, 68, 88, 110, 128].map((x, i) => (
                <rect key={x} x={x} y={y - 22 - (i % 2) * 6} width="8" height={22 + (i % 2) * 6} rx="1.5" fill={[p.primary, p.accent, p.surface, p.primary][i % 4]} opacity={0.85} />
              ))}
            </g>
          ))}
          <path d="M86 190 C 56 190, 48 164, 48 142 C 48 118, 64 106, 86 108 C 110 106, 146 112, 158 138 C 168 160, 156 184, 132 188 L 124 218 H 94 Z" fill={p.primary} />
          <path d="M64 152 C 74 138, 118 134, 148 148 L 142 182 H 70 Z" fill={p.accent} opacity="0.8" />
          <path d="M48 148 C 34 150, 34 178, 52 180 M 156 146 C 172 148, 172 176, 154 178" stroke={p.primary} strokeWidth="12" strokeLinecap="round" fill="none" />
          <rect x="74" y="188" width="14" height="30" rx="4" fill={woodDark} />
          <rect x="128" y="188" width="14" height="30" rx="4" fill={woodDark} />
          <path d="M186 190 V106" stroke={woodDark} strokeWidth="4" />
          <path d="M168 110 H204 L216 76 H156 Z" fill={p.accent} />
          <circle cx="186" cy="96" r="34" fill={glow} opacity="0.15" />
          <ellipse cx="186" cy="224" rx="62" ry="7" fill={woodDark} opacity="0.2" />
          <g transform="translate(212 196)">
            <rect x="-26" y="-8" width="52" height="6" rx="2" fill={p.accent} />
            <rect x="-22" y="-16" width="42" height="8" rx="2" fill={p.primary} />
            <rect x="-18" y="-23" width="34" height="7" rx="2" fill={cream} />
          </g>
          <g transform="translate(294 184)">
            <rect x="-20" y="-34" width="40" height="6" rx="2" fill={wood} />
            <rect x="-16" y="-28" width="6" height="28" rx="2" fill={wood} />
            <rect x="10" y="-28" width="6" height="28" rx="2" fill={wood} />
            <rect x="-12" y="-46" width="20" height="14" rx="4" fill={p.surface} stroke={line} strokeWidth="1.2" />
            <path d="M8 -40 C 18 -40, 18 -32, 8 -34" stroke={p.surface} strokeWidth="3" fill="none" />
            <Steam x={-2} y={-50} color={cream} />
          </g>
        </>
      );

    case 'bakery':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="0" y="0" width="360" height="62" fill={p.surface} opacity="0.55" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <path key={i} d={`M${i * 42} 16 H${i * 42 + 21} L${i * 42 + 16} 58 H${i * 42 - 16} Z`} fill={i % 2 ? p.accent : p.primary} opacity="0.82" />
          ))}
          <path d="M0 62 H360" stroke={woodDark} strokeWidth="5" />
          <rect x="40" y="92" width="280" height="126" rx="10" fill={p.surface} opacity="0.7" stroke={woodDark} strokeWidth="6" />
          <rect x="54" y="176" width="252" height="8" rx="3" fill={wood} />
          <rect x="54" y="132" width="252" height="8" rx="3" fill={wood} />
          {[80, 126, 172, 216, 262].map((x) => (
            <g key={x} transform={`translate(${x} 168)`}>
              <ellipse cx="0" cy="4" rx="21" ry="9" fill={p.accent} />
              <path d="M-16 0 C -14 -18, 16 -18, 18 0 Z" fill={p.accent} opacity="0.82" />
              <path d="M-8 -9 L 6 -9 M-10 -3 L 8 -3" stroke={cream} strokeWidth="2" />
            </g>
          ))}
          <g transform="translate(126 118)">
            <path d="M-38 12 C -38 -18, 38 -18, 38 12 Z" fill={p.primary} opacity="0.8" />
            <circle cx="0" cy="-24" r="5" fill={p.accent} />
            <rect x="-40" y="10" width="80" height="8" rx="3" fill={cream} />
          </g>
          <g transform="translate(248 120)">
            <path d="M-24 8 C -24 -8, 24 -8, 24 8 Z" fill={p.accent} opacity="0.86" />
            <path d="M-12 -4 L 12 -4 M-8 2 L 10 2" stroke={cream} strokeWidth="2" />
          </g>
          <g transform="translate(186 42)">
            <circle cx="0" cy="4" r="18" fill={cream} stroke={woodDark} strokeWidth="3" />
            <path d="M-8 2 C -4 -8, 6 -6, 8 4" stroke={p.accent} strokeWidth="3" fill="none" />
          </g>
          <rect x="0" y="218" width="360" height="22" fill={woodDark} />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <path key={i} d={`M${i * 42} 218 V240`} stroke={wood} strokeWidth="2" opacity="0.5" />)}
          <Plant x={34} y={196} s={0.9} c={c} />
          <path d="M330 198 H 346 V 218 H 330 Z" fill={p.accent} opacity="0.72" />
          <path d="M333 198 C 330 184, 342 178, 344 190" stroke={p.accent} strokeWidth="3" fill="none" />
        </>
      );

    case 'rain-window':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="58" y="22" width="244" height="156" rx="8" fill={`url(#sky)`} stroke={woodDark} strokeWidth="10" />
          <path d="M180 22 V178 M58 100 H302" stroke={woodDark} strokeWidth="6" />
          <path d="M58 146 C 110 124, 156 136, 194 146 T 302 138 V178 H58 Z" fill={hillBack} opacity="0.85" />
          <path d="M58 162 C 110 148, 180 160, 224 154 T 302 162 V178 H58 Z" fill={hillFront} opacity="0.92" />
          {[0, 20, 44, 70, 98, 122, 152, 180, 206, 232, 258, 284].map((x, i) => (
            <g key={x} opacity={i % 2 ? 0.5 : 0.7}>
              <line x1={x + 12} y1={26 + (i * 19) % 86} x2={x + 6} y2={44 + (i * 19) % 86} stroke={cream} strokeWidth="1.6" strokeLinecap="round" />
              <line x1={x + 38} y1={96 + (i * 13) % 66} x2={x + 33} y2={112 + (i * 13) % 66} stroke={cream} strokeWidth="1.4" strokeLinecap="round" />
            </g>
          ))}
          <ellipse cx="138" cy="68" rx="42" ry="16" fill={cream} opacity="0.3" />
          <ellipse cx="222" cy="58" rx="48" ry="18" fill={cream} opacity="0.24" />
          <rect x="42" y="178" width="276" height="16" rx="5" fill={wood} />
          <rect x="48" y="194" width="264" height="10" fill={woodDark} opacity="0.55" />
          <g transform="translate(108 166)">
            <rect x="-18" y="-22" width="36" height="26" rx="6" fill={p.accent} />
            <path d="M18 -14 C 32 -14, 32 0, 18 -2" stroke={p.accent} strokeWidth="5" fill="none" />
            <Steam x={-2} y={-28} color={cream} />
          </g>
          <Plant x={250} y={176} s={1.05} c={c} />
          <path d="M314 226 C 310 200, 312 184, 328 178 C 336 188, 338 206, 332 226 Z" fill={p.text} opacity="0.75" />
          <circle cx="330" cy="184" r="12" fill={p.text} opacity="0.75" />
          <path d="M318 180 L 314 170 L 322 176 Z M 338 180 L 344 172 L 334 176 Z" fill={p.text} opacity="0.75" />
          <path d="M336 208 C 352 212, 346 228, 332 226" stroke={p.text} strokeWidth="7" fill="none" opacity="0.75" strokeLinecap="round" />
          <g opacity="0.55">
            {[84, 126, 210, 272].map((x, i) => (
              <path key={x} d={`M${x} ${40 + i * 17} q 6 8 0 16`} stroke={cream} strokeWidth="1.5" fill="none" />
            ))}
          </g>
        </>
      );

    case 'snow-cabin':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <Stars c={c} count={12} />
          <SunOrMoon c={c} x={62} y={58} />
          <path d="M0 152 C 64 122, 118 144, 184 138 C 248 132, 300 120, 360 148 V240 H0 Z" fill={cream} opacity="0.28" />
          <path d="M0 176 C 82 160, 146 172, 206 168 C 268 164, 310 172, 360 180 V240 H0 Z" fill={cream} opacity="0.5" />
          <g fill={p.primary} opacity="0.88">
            <path d="M36 180 L 58 120 L 80 180 Z" /><path d="M56 184 L 82 102 L 108 184 Z" /><path d="M92 180 L 112 132 L 132 180 Z" />
            <path d="M270 182 L 292 112 L 314 182 Z" /><path d="M302 186 L 330 96 L 358 186 Z" />
          </g>
          <path d="M56 140 L 82 102 L 108 140 M 302 144 L 330 96 L 358 144 M 36 154 L 58 120 L 80 154" stroke={cream} strokeWidth="6" fill="none" opacity="0.7" strokeLinejoin="round" />
          <rect x="148" y="112" width="122" height="86" rx="4" fill={woodDark} />
          <path d="M132 116 L 168 72 H 252 L 286 116 Z" fill={wood} />
          <path d="M132 116 L 168 72 H 252 L 286 116" stroke={cream} strokeWidth="9" fill="none" strokeLinejoin="round" opacity="0.9" />
          <rect x="216" y="72" width="18" height="34" rx="2" fill={woodDark} />
          <path d="M225 72 C 214 58, 240 48, 228 34 C 246 42, 240 58, 230 62" stroke={cream} strokeWidth="4" fill="none" opacity="0.45" strokeLinecap="round" />
          <rect x="164" y="134" width="28" height="30" rx="3" fill={glow} />
          <rect x="222" y="134" width="28" height="30" rx="3" fill={glow} />
          <path d="M178 134 V164 M164 149 H192 M236 134 V164 M222 149 H250" stroke={woodDark} strokeWidth="3" />
          <circle cx="178" cy="148" r="26" fill={glow} opacity="0.16" />
          <circle cx="236" cy="148" r="26" fill={glow} opacity="0.16" />
          <rect x="198" y="148" width="18" height="50" rx="2" fill={p.bg} />
          <circle cx="211" cy="174" r="2" fill={shine} />
          {[40, 84, 128, 174, 220, 266, 308, 338].map((x, i) => (
            <circle key={x} cx={x} cy={30 + ((i * 41) % 120)} r={i % 2 ? 1.8 : 1.2} fill={cream} opacity="0.8" />
          ))}
          <path d="M310 206 C 322 198, 336 198, 348 206 C 338 214, 322 214, 310 206 Z" fill={cream} opacity="0.7" />
        </>
      );

    case 'clay-balcony':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <path d="M66 196 V86 C 66 20, 294 20, 294 86 V196 Z" fill={`url(#sky)`} />
          <path d="M66 154 C 112 132, 166 140, 204 150 C 242 160, 272 140, 294 148 V196 H66 Z" fill={hillBack} opacity="0.85" />
          <path d="M66 174 C 120 156, 186 166, 236 162 C 264 160, 284 164, 294 170 V196 H66 Z" fill={hillFront} opacity="0.9" />
          <SunOrMoon c={c} x={248} y={78} />
          <path d="M66 196 V86 C 66 20, 294 20, 294 86 V196" fill="none" stroke={woodDark} strokeWidth="12" />
          <rect x="0" y="196" width="360" height="44" fill={p.surface} opacity="0.9" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M${i * 56} 196 L ${i * 56 - 24} 240`} stroke={p.bg} strokeWidth="2" opacity="0.5" />)}
          <rect x="38" y="150" width="284" height="12" rx="4" fill={wood} />
          <rect x="38" y="162" width="284" height="8" fill={woodDark} opacity="0.5" />
          {[52, 76, 102, 130, 158, 186, 214, 242, 270, 298].map((x, i) => (
            <rect key={x} x={x - 5} y={166 + (i % 2) * 10} width="10" height={22 - (i % 2) * 6} rx="4" fill={p.surface} stroke={woodDark} strokeWidth="1.5" />
          ))}
          {[84, 206, 314].map((x, i) => (
            <g key={x} transform={`translate(${x} 150)`}>
              <path d={`M-20 0 H20 L15 -30 H-15 Z`} fill={p.accent} opacity="0.9" />
              <rect x="-22" y="-34" width="44" height="7" rx="3" fill={p.accent} />
              <Foliage x={-6} y={-32} s={i === 1 ? 1.3 : 1} c={c} />
              <Foliage x={8} y={-30} s={0.85} c={c} />
            </g>
          ))}
          <path d="M150 32 C 172 32, 184 46, 184 60 C 184 78, 166 88, 150 88 C 134 88, 116 78, 116 60 C 116 46, 128 32, 150 32 Z" fill={p.surface} opacity="0.5" />
          <path d="M150 0 V22" stroke={woodDark} strokeWidth="2" />
          <path d="M132 48 H168 L162 76 H138 Z" fill={p.surface} opacity="0.9" stroke={woodDark} strokeWidth="2" />
          <circle cx="150" cy="62" r="7" fill={glow} opacity="0.85" />
          <circle cx="150" cy="62" r="24" fill={glow} opacity="0.14" />
          <path d="M320 184 C 330 170, 344 170, 350 182" stroke={leaf} strokeWidth="3" fill="none" />
          <circle cx="334" cy="174" r="5" fill={p.accent} />
        </>
      );

    case 'orchard-bench':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <SunOrMoon c={c} x={288} y={54} />
          <path d="M0 150 C 70 124, 142 132, 206 146 C 262 158, 310 138, 360 144 V240 H0 Z" fill={hillBack} opacity="0.86" />
          <path d="M0 176 C 86 160, 154 170, 236 170 C 292 170, 330 176, 360 180 V240 H0 Z" fill={hillFront} opacity="0.9" />
          <rect x="70" y="112" width="22" height="106" rx="8" fill={woodDark} />
          <path d="M82 146 C 60 130, 42 122, 28 122 M 88 138 C 112 116, 134 108, 152 106 M82 122 C 82 100, 84 86, 88 72" stroke={woodDark} strokeWidth="8" fill="none" strokeLinecap="round" />
          <g fill={p.primary} opacity="0.9">
            <circle cx="52" cy="98" r="46" /><circle cx="102" cy="74" r="52" /><circle cx="154" cy="92" r="40" /><circle cx="92" cy="116" r="42" /><circle cx="18" cy="106" r="28" />
          </g>
          <g fill={p.accent}>
            {[[34, 84], [66, 104], [90, 62], [118, 88], [142, 102], [78, 122], [122, 54], [156, 78]].map(([x, y]) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y} r="6" />
                <circle cx={x - 2} cy={y - 2} r="2" fill={shine} opacity="0.7" />
                <path d={`M${x} ${y - 6} l 2 -4`} stroke={woodDark} strokeWidth="1.4" />
              </g>
            ))}
          </g>
          <g transform="translate(206 164)">
            <rect x="-78" y="8" width="164" height="12" rx="4" fill={wood} />
            <rect x="-78" y="-28" width="164" height="12" rx="4" fill={wood} />
            <rect x="-78" y="-44" width="164" height="10" rx="4" fill={wood} />
            {[-64, 64].map((x) => (
              <g key={x}>
                <rect x={x} y="-44" width="10" height="78" rx="3" fill={woodDark} />
                <rect x={x - 2} y="14" width="14" height="30" rx="3" fill={woodDark} />
              </g>
            ))}
            <rect x="-76" y="-12" width="160" height="8" rx="3" fill={woodDark} opacity="0.35" />
          </g>
          <g transform="translate(272 200)">
            <path d="M-24 10 L -18 -18 H 20 L 26 10 Z" fill={wood} stroke={woodDark} strokeWidth="2" />
            <path d="M-18 -18 C -18 -36, 20 -36, 20 -18" stroke={woodDark} strokeWidth="4" fill="none" />
            {[[-8, -14], [4, -12], [14, -16], [-2, -22]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="6" fill={p.accent} />)}
          </g>
          <path d="M250 94 L 266 84 L 274 98 L 258 104 Z" fill={p.accent} opacity="0.8" />
          <path d="M258 96 L 270 90 M 262 98 L 272 94" stroke={woodDark} strokeWidth="1.2" />
          <g stroke={leaf} strokeWidth="2" fill="none" opacity="0.7">
            <path d="M24 212 C 26 202, 32 200, 36 208" /><path d="M326 224 C 328 214, 334 212, 338 220" />
          </g>
        </>
      );

    case 'lake-dock':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <Stars c={c} count={10} />
          <SunOrMoon c={c} x={286} y={62} />
          <path d="M0 116 C 58 92, 116 102, 166 110 C 224 120, 286 96, 360 112 V150 H0 Z" fill={hillBack} opacity="0.9" />
          <path d="M0 130 C 72 118, 128 126, 188 130 C 252 134, 300 124, 360 132 V160 H0 Z" fill={hillFront} opacity="0.86" />
          <rect x="0" y="148" width="360" height="92" fill={p.primary} opacity="0.34" />
          <path d="M0 164 Q 40 156 80 164 T 160 164 T 240 164 T 320 164 T 400 164 V240 H0 Z" fill={p.primary} opacity="0.48" />
          <path d="M0 190 Q 46 180 92 190 T 184 190 T 276 190 T 368 190 V240 H0 Z" fill={p.primary} opacity="0.62" />
          <g fill={shine} opacity="0.45">
            {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={258 - i * 5} y={164 + i * 12} width={56 + i * 10} height="3" rx="1.5" />)}
          </g>
          <g transform="translate(52 190)">
            <path d="M0 36 C -4 10, 2 -12, 8 -36 M 14 36 C 18 14, 18 -4, 24 -28 M 28 36 C 30 18, 34 6, 42 -14" stroke={leaf} strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse cx="8" cy="-34" rx="4" ry="12" fill={woodDark} />
            <ellipse cx="24" cy="-26" rx="4" ry="11" fill={woodDark} />
            <ellipse cx="42" cy="-12" rx="4" ry="10" fill={woodDark} />
          </g>
          <g>
            <path d="M112 196 L 250 196 L 278 232 L 136 232 Z" fill={wood} />
            <path d="M112 196 L 250 196 L 254 204 L 116 204 Z" fill={woodDark} opacity="0.4" />
            {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${128 + i * 30} 196 L ${148 + i * 28} 232`} stroke={woodDark} strokeWidth="2" opacity="0.5" />)}
            <path d="M134 204 V232 M264 204 V232" stroke={woodDark} strokeWidth="7" />
          </g>
          <g transform="translate(276 172)">
            <path d="M-40 16 C -34 30, 34 30, 42 16 L 30 0 H -28 Z" fill={p.accent} />
            <path d="M-26 8 C -10 14, 18 14, 34 8" stroke={cream} strokeWidth="4" fill="none" opacity="0.8" />
            <path d="M0 0 V-26 M0 -26 L 22 -16 L 0 -10 Z" fill={cream} />
          </g>
          <path d="M190 66 Q 198 58 206 66 M 212 82 Q 220 76 228 82" stroke={cream} strokeWidth="2" fill="none" opacity="0.7" strokeLinecap="round" />
          <ellipse cx="264" cy="164" rx="34" ry="8" fill={cream} opacity="0.5" />
        </>
      );

    case 'wood-desk':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="0" y="0" width="360" height="150" fill={p.surface} opacity="0.42" />
          <rect x="18" y="20" width="118" height="118" rx="6" fill={woodDark} opacity="0.85" />
          {[40, 72, 104].map((y) => [34, 58, 82, 106].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill={wood} opacity="0.45" />))}
          <path d="M40 48 H70 M40 60 V84 M80 44 V70 M98 86 H116 M108 78 V98" stroke={p.accent} strokeWidth="6" strokeLinecap="round" />
          <path d="M84 48 L 96 62" stroke={woodDark} strokeWidth="3" />
          <rect x="160" y="40" width="178" height="10" rx="4" fill={woodDark} />
          {[174, 204, 236, 268, 304].map((x, i) => (
            <g key={x}>
              <rect x={x - 10} y={i % 2 ? 12 : 20} width="20" height={i % 2 ? 28 : 20} rx="4" fill={i % 2 ? p.primary : p.accent} opacity="0.86" />
              <rect x={x - 12} y={i % 2 ? 8 : 16} width="24" height="5" rx="2" fill={woodDark} />
            </g>
          ))}
          <rect x="0" y="158" width="360" height="82" fill={wood} />
          <rect x="0" y="158" width="360" height="12" fill={woodDark} opacity="0.42" />
          {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${i * 84} 174 C ${i * 84 + 26} 166, ${i * 84 + 44} 178, ${i * 84 + 80} 170`} stroke={woodDark} strokeWidth="1.4" fill="none" opacity="0.28" />)}
          <g transform="translate(74 158)">
            <rect x="-6" y="-4" width="12" height="8" rx="3" fill={woodDark} />
            <path d="M0 -2 V-52 L 34 -64" stroke={woodDark} strokeWidth="5" fill="none" strokeLinecap="round" />
            <path d="M26 -78 H52 L60 -56 H18 Z" fill={p.accent} />
            <circle cx="39" cy="-54" r="32" fill={glow} opacity="0.18" />
          </g>
          <g transform="translate(194 182)">
            <path d="M-52 8 L -42 -6 H 20 L 34 -16 L 44 -8 L 32 12 H -34 Z" fill={cream} />
            <path d="M-30 -2 H 18 M-24 4 H 22 M 20 -8 H 38" stroke={line} strokeWidth="1.5" opacity="0.55" />
            <path d="M-30 -2 C -12 -8, 4 -8, 18 -2" stroke={p.accent} strokeWidth="2" fill="none" opacity="0.6" />
          </g>
          <g transform="translate(282 164)">
            <rect x="-18" y="-34" width="36" height="40" rx="6" fill={p.primary} />
            <path d="M-10 -34 L -12 -58 M 0 -34 V-64 M 10 -34 L 14 -56" stroke={p.accent} strokeWidth="4" strokeLinecap="round" />
            <path d="M-8 -50 L -6 -66 M 4 -52 L 6 -68" stroke={woodDark} strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          </g>
          <g transform="translate(126 190)">
            <rect x="-10" y="-16" width="20" height="18" rx="4" fill={p.surface} stroke={line} strokeWidth="1.4" />
            <path d="M10 -10 C 20 -10, 20 0, 10 -2" stroke={p.surface} strokeWidth="3" fill="none" />
            <Steam x={0} y={-20} color={cream} />
          </g>
          <path d="M310 202 C 322 194, 330 202, 320 212 C 332 218, 320 226, 310 218 Z" fill={shine} opacity="0.32" />
        </>
      );

    case 'cocoa-nightstand':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <path d="M0 24 C 56 24, 86 48, 86 90 V240 H0 Z" fill={p.primary} opacity="0.78" />
          <path d="M0 32 C 44 32, 66 52, 68 90 V204 H0 Z" fill={cream} opacity="0.28" />
          <ellipse cx="40" cy="88" rx="34" ry="28" fill={cream} opacity="0.85" />
          <path d="M0 112 C 38 104, 66 122, 82 140 V240 H0 Z" fill={p.accent} opacity="0.62" />
          <g transform="translate(236 24)">
            <rect x="-58" y="0" width="116" height="116" rx="8" fill={`url(#sky)`} stroke={woodDark} strokeWidth="7" />
            <path d="M-58 62 H58 M0 0 V116" stroke={woodDark} strokeWidth="4" />
            <SunOrMoon c={c} x={24} y={34} />
            <Stars c={c} count={7} />
          </g>
          <rect x="128" y="142" width="176" height="12" rx="4" fill={woodDark} />
          <g transform="translate(216 142)">
            <rect x="-56" y="0" width="112" height="86" rx="7" fill={wood} />
            <rect x="-48" y="12" width="96" height="24" rx="4" fill={woodDark} opacity="0.55" />
            <circle cx="0" cy="24" r="4" fill={shine} />
            <rect x="-48" y="48" width="96" height="24" rx="4" fill={woodDark} opacity="0.55" />
            <circle cx="0" cy="60" r="4" fill={shine} />
          </g>
          <g transform="translate(216 140)">
            <rect x="-6" y="-38" width="12" height="38" rx="3" fill={woodDark} />
            <path d="M-28 -66 L 28 -66 L 38 -38 H -38 Z" fill={p.accent} />
            <circle cx="0" cy="-48" r="50" fill={glow} opacity="0.16" />
            <rect x="-34" y="-66" width="68" height="6" rx="3" fill={woodDark} />
          </g>
          <g transform="translate(286 138)">
            <rect x="-15" y="-30" width="30" height="30" rx="5" fill={cream} stroke={line} strokeWidth="1.4" />
            <rect x="-18" y="-34" width="36" height="5" rx="2" fill={p.accent} />
            <path d="M15 -22 C 27 -22, 27 -6, 15 -10" stroke={cream} strokeWidth="4" fill="none" />
            <Steam x={0} y={-38} color={cream} />
          </g>
          <g transform="translate(170 138)">
            <rect x="-18" y="-8" width="36" height="8" rx="2" fill={p.primary} />
            <rect x="-14" y="-14" width="30" height="6" rx="2" fill={cream} />
            <path d="M-6 -10 V-2 M 8 -10 V-2" stroke={line} strokeWidth="1.2" opacity="0.6" />
            <path d="M0 -14 C -2 -24, 4 -26, 2 -34 C 10 -28, 8 -18, 6 -14" fill={glow} />
            <circle cx="0" cy="-24" r="18" fill={glow} opacity="0.12" />
          </g>
          <path d="M176 110 C 164 116, 172 128, 184 122 L 198 112" fill={p.surface} opacity="0.82" />
          <path d="M176 110 C 164 116, 172 128, 184 122" stroke={line} strokeWidth="1.2" fill="none" />
          <path d="M84 230 C 100 216, 122 218, 138 230 C 124 238, 98 238, 84 230 Z" fill={p.surface} opacity="0.55" />
        </>
      );

    case 'beach-hut':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <SunOrMoon c={c} x={66} y={56} />
          <path d="M0 124 H360 V150 H0 Z" fill={p.primary} opacity="0.42" />
          <path d="M0 132 Q 30 124 60 132 T 120 132 T 180 132 T 240 132 T 300 132 T 360 132 V150 H0 Z" fill={p.primary} opacity="0.55" />
          <path d="M0 150 C 72 142, 130 154, 194 148 C 258 142, 310 154, 360 148 V240 H0 Z" fill={cream} opacity="0.72" />
          <path d="M0 182 C 90 170, 170 186, 250 176 C 306 170, 334 178, 360 176 V240 H0 Z" fill={p.accent} opacity="0.28" />
          <g transform="translate(220 68)">
            <rect x="-58" y="10" width="132" height="94" rx="5" fill={p.surface} />
            {[0, 1, 2, 3].map((i) => (
              <rect key={i} x={-58 + i * 34} y="10" width="18" height="94" fill={i % 2 ? p.accent : p.primary} opacity="0.62" />
            ))}
            <path d="M-74 14 L -44 -26 H 96 L 122 14 Z" fill={p.accent} opacity="0.86" />
            {[0, 1, 2, 3, 4].map((i) => (
              <path key={i} d={`M${-68 + i * 34} 10 L ${-44 + i * 34} -24`} stroke={cream} strokeWidth="8" opacity="0.5" />
            ))}
            <rect x="-18" y="44" width="42" height="60" rx="4" fill={woodDark} />
            <rect x="-10" y="54" width="26" height="20" rx="2" fill={glow} />
            <path d="M-10 64 H16 M3 54 V74" stroke={woodDark} strokeWidth="2" />
            <ellipse cx="8" cy="120" rx="92" ry="8" fill={woodDark} opacity="0.18" />
          </g>
          <g transform="translate(86 184)">
            <path d="M-46 18 C -34 -10, 34 -10, 46 18 Z" fill={p.primary} />
            <path d="M-40 6 C -10 14, 12 14, 42 6" stroke={cream} strokeWidth="4" fill="none" opacity="0.6" />
            <path d="M0 -2 V-52 M0 -52 C 28 -42, 30 -24, 6 -26 Z" fill={p.accent} />
            <path d="M0 -30 V18" stroke={woodDark} strokeWidth="3" />
          </g>
          <path d="M30 208 C 44 198, 58 200, 66 210 C 54 216, 38 216, 30 208 Z" fill={p.accent} opacity="0.86" />
          <path d="M46 204 C 48 196, 52 194, 56 198" stroke={cream} strokeWidth="2" fill="none" />
          <circle cx="302" cy="204" r="9" fill={p.accent} opacity="0.85" />
          <path d="M298 196 L 302 188 L 306 196 M302 212 V220 M290 200 L 282 202 M314 200 L 322 202" stroke={p.accent} strokeWidth="2.5" strokeLinecap="round" opacity="0.72" />
          <path d="M140 76 Q 148 69 156 76 M 162 88 Q 170 82 178 88" stroke={cream} strokeWidth="2" fill="none" opacity="0.72" strokeLinecap="round" />
        </>
      );

    case 'wildflower-jar':
      return (
        <>
          <rect width="360" height="240" fill={p.bg} />
          <rect x="168" y="18" width="164" height="118" rx="8" fill={`url(#sky)`} stroke={woodDark} strokeWidth="6" />
          <path d="M250 18 V136 M168 78 H332" stroke={woodDark} strokeWidth="4" />
          <SunOrMoon c={c} x={290} y={54} />
          <path d="M168 136 L 224 240 H 66 L 132 136 Z" fill={shine} opacity="0.11" />
          <path d="M250 136 L 286 198 H 214 Z" fill={shine} opacity="0.12" />
          <rect x="0" y="170" width="360" height="70" fill={wood} />
          <rect x="0" y="170" width="360" height="10" fill={woodDark} opacity="0.38" />
          <g transform="translate(150 176)">
            <path d="M-22 0 H22 L18 -56 H-18 Z" fill={p.surface} opacity="0.72" stroke={line} strokeWidth="1.4" />
            <rect x="-25" y="-62" width="50" height="8" rx="3" fill={p.surface} opacity="0.85" stroke={line} strokeWidth="1.2" />
            <path d="M-4 -58 V-16 M-12 -58 C -28 -94, -48 -102, -56 -118 M 0 -58 C -6 -100, -16 -114, -26 -132 M 9 -58 C 22 -94, 42 -104, 52 -126 M 14 -58 C 28 -82, 44 -88, 66 -96" stroke={leaf} strokeWidth="3" fill="none" strokeLinecap="round" />
            {[
              [-58, -122, p.accent], [-28, -134, p.primary], [50, -128, p.accent], [68, -98, p.primary], [-8, -96, p.accent],
            ].map(([x, y, fill], i) => (
              <g key={i} transform={`translate(${x} ${y})`}>
                {[0, 60, 120, 180, 240, 300].map((deg) => (
                  <ellipse key={deg} cx={Math.cos((deg * Math.PI) / 180) * 9} cy={Math.sin((deg * Math.PI) / 180) * 9} rx="6" ry="3.6" fill={fill as string} transform={`rotate(${deg} ${Math.cos((deg * Math.PI) / 180) * 9} ${Math.sin((deg * Math.PI) / 180) * 9})`} opacity="0.92" />
                ))}
                <circle cx="0" cy="0" r="5" fill={shine} />
              </g>
            ))}
          </g>
          <g transform="translate(54 198)">
            <path d="M-30 10 L -26 -4 H 22 L 30 10 Z" fill={p.surface} opacity="0.84" />
            <path d="M-22 -4 C -16 -18, 16 -18, 22 -4" fill={p.accent} opacity="0.42" />
            <path d="M-22 12 C -10 8, 12 8, 22 12" stroke={line} strokeWidth="1.4" fill="none" opacity="0.5" />
          </g>
          <g transform="translate(282 160)">
            <rect x="-18" y="-6" width="36" height="42" rx="5" fill={cream} stroke={line} strokeWidth="1.3" />
            <path d="M-10 -6 C -8 -28, 8 -28, 10 -6" stroke={line} strokeWidth="1.4" fill="none" opacity="0.6" />
            <path d="M-4 4 C 6 2, 8 12, 0 16 C -8 22, 0 32, 10 26" stroke={p.accent} strokeWidth="2" fill="none" />
          </g>
          <path d="M226 72 C 240 58, 258 62, 264 76 C 252 86, 234 86, 226 72 Z" fill={p.accent} opacity="0.82" />
          <path d="M226 72 C 238 72, 250 76, 264 76" stroke={woodDark} strokeWidth="2" fill="none" opacity="0.55" />
          <path d="M240 68 C 238 58, 230 54, 224 56 C 230 62, 234 68, 240 68 M 242 70 C 252 70, 258 64, 260 58" fill={p.surface} opacity="0.8" />
          {[[36, 204], [96, 220], [190, 194], [318, 214], [238, 226], [130, 200], [286, 176]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="5" ry="2.4" fill={i % 2 ? p.accent : p.primary} opacity="0.72" transform={`rotate(${i * 34} ${x} ${y})`} />
          ))}
        </>
      );

    case 'rooftop-stars':
      return (
        <>
          <rect width="360" height="240" fill={`url(#sky)`} />
          <Stars c={c} count={16} />
          <SunOrMoon c={c} x={286} y={50} />
          <g fill={p.bg} opacity="0.82">
            <rect x="0" y="134" width="62" height="98" /><rect x="54" y="110" width="54" height="122" />
            <rect x="100" y="142" width="66" height="90" /><rect x="158" y="122" width="56" height="110" />
            <rect x="208" y="138" width="70" height="94" /><rect x="272" y="116" width="48" height="116" /><rect x="314" y="132" width="46" height="100" />
          </g>
          <g fill={glow} opacity="0.78">
            {[[18, 154], [36, 170], [72, 134], [88, 152], [116, 162], [134, 182], [176, 146], [194, 168], [228, 162], [246, 182], [288, 142], [304, 162], [330, 158], [346, 180]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height="10" rx="1.5" />)}
          </g>
          <path d="M0 196 H360 V240 H0 Z" fill={woodDark} />
          <path d="M0 196 H360 V206 H0 Z" fill={wood} opacity="0.6" />
          <path d="M0 196 H360" stroke={cream} strokeWidth="3" opacity="0.45" />
          <path d="M20 26 C 96 52, 150 44, 204 54 C 262 64, 312 46, 352 28" stroke={woodDark} strokeWidth="2" fill="none" />
          {[36, 78, 124, 172, 218, 264, 310, 344].map((x, i) => (
            <g key={x}>
              <path d={`M${x} ${32 + Math.sin((x / 360) * Math.PI) * 26}`} stroke={woodDark} strokeWidth="1.2" />
              <circle cx={x} cy={38 + Math.sin((x / 360) * Math.PI) * 26} r="5" fill={i % 2 ? glow : p.primary} />
              <circle cx={x} cy={38 + Math.sin((x / 360) * Math.PI) * 26} r="10" fill={glow} opacity="0.12" />
            </g>
          ))}
          <g transform="translate(92 196)">
            <path d="M-54 8 C -48 -18, 32 -22, 50 0 C 60 14, 46 24, 24 24 H-34 C -50 24, -54 16, -54 8 Z" fill={p.primary} />
            <path d="M-38 0 C -16 -12, 20 -12, 38 0" stroke={cream} strokeWidth="3" fill="none" opacity="0.5" />
            <ellipse cx="-16" cy="-10" rx="20" ry="10" fill={cream} opacity="0.85" />
            <ellipse cx="16" cy="-12" rx="18" ry="9" fill={p.accent} opacity="0.8" />
            <path d="M-26 34 C 0 28, 24 30, 42 36" stroke={woodDark} strokeWidth="8" fill="none" strokeLinecap="round" />
            <rect x="-46" y="28" width="82" height="14" rx="5" fill={p.surface} stroke={line} strokeWidth="1.2" />
          </g>
          <g transform="translate(266 186)">
            <path d="M-18 34 L -36 50 M -18 34 L 0 50 M -18 34 L -18 52" stroke={woodDark} strokeWidth="5" strokeLinecap="round" />
            <g transform="rotate(-24 266 160)">
              <rect x="-56" y="-8" width="76" height="18" rx="9" fill={p.primary} />
              <rect x="14" y="-13" width="18" height="28" rx="5" fill={p.accent} />
              <rect x="-60" y="-4" width="12" height="10" rx="4" fill={woodDark} />
            </g>
            <circle cx="-18" cy="26" r="9" fill={wood} />
          </g>
          <g transform="translate(232 226)">
            <rect x="-18" y="-14" width="24" height="28" rx="4" fill={cream} stroke={line} strokeWidth="1.2" />
            <path d="M-8 -14 V14 M-18 0 H6" stroke={line} strokeWidth="1.5" opacity="0.55" />
            <circle cx="16" cy="0" r="14" fill={p.surface} stroke={line} strokeWidth="2" />
            <path d="M16 0 L 24 -8" stroke={p.accent} strokeWidth="2" />
          </g>
        </>
      );
  }
  return null;
}

/* Small spout for the tea pot, kept separate to keep the shelf block tidy. */
function PathSpout({ color }: { color: string }) {
  return <path d="M-22 -2 C -36 -2, -40 -12, -48 -12" stroke={color} strokeWidth="5" fill="none" strokeLinecap="round" />;
}

export function DynamicScene({ className = '', showCaption = true }: { className?: string; showCaption?: boolean }) {
  const status = useDynamicStatus();
  const c = useMemo(() => sceneColors(status), [status]);
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const sky = `${id}-sky`;
  return (
    <figure className={`dynamic-scene ${className}`} data-scene={status.scene} data-frame={status.frame}>
      <svg viewBox="0 0 360 240" role="img" aria-label={`${status.sceneLabel}: ${status.variantName}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.skyTop} />
            <stop offset="56%" stopColor={c.skyMid} />
            <stop offset="100%" stopColor={c.skyLow} />
          </linearGradient>
        </defs>
        <rect width="360" height="240" fill={`url(#${sky})`} />
        <SceneArt kind={status.scene} c={c} />
        <rect width="360" height="240" fill="none" stroke={c.line} strokeWidth="2" opacity="0.12" />
      </svg>
      {showCaption && (
        <figcaption className="dynamic-scene-caption">
          <span>{status.sceneLabel}</span>
          <strong>{status.variantName}</strong>
        </figcaption>
      )}
      <span className="dynamic-scene-frame" aria-hidden="true" />
    </figure>
  );
}

/* --------------------------------------------------------------- atmosphere */

export function DynamicAtmosphere() {
  const status = useDynamicStatus();
  const weather = status.factors.weather;
  const kind = weather === 'rain' || weather === 'storm' ? 'drop' : weather === 'snow' ? 'flake' : weather === 'fog' ? 'fog' : status.motif === 'leaf' ? 'leaf' : 'mote';
  const falling = kind === 'drop' || kind === 'flake' || kind === 'leaf';
  const particles = useMemo(() => {
    const count = weather === 'rain' || weather === 'storm' ? 26 : weather === 'snow' ? 20 : 14;
    return Array.from({ length: count }, (_, i) => ({
      left: `${(i * 37 + 11) % 100}%`,
      top: falling ? `${-10 - (i % 5) * 7}vh` : `${(i * 17 + 5) % 86}%`,
      delay: `${-((i * 0.73) % 6).toFixed(2)}s`,
      duration: `${weather === 'storm' ? 0.8 + (i % 5) * 0.1 : weather === 'rain' ? 1.4 + (i % 4) * 0.18 : 4 + (i % 7) * 0.8}s`,
      size: `${5 + (i % 4) * 2}px`,
      drift: `${((i % 7) - 3) * 12}px`,
    }));
  }, [weather, falling]);

  return (
    <div className="dynamic-atmosphere" aria-hidden="true" data-weather={weather} data-pattern={status.pattern} data-motif={status.motif}>
      <span className="dynamic-atmosphere-glow dynamic-atmosphere-glow-a" />
      <span className="dynamic-atmosphere-glow dynamic-atmosphere-glow-b" />
      <span className="dynamic-atmosphere-pattern" />
      {kind === 'fog' ? (
        <>
          <span className="dynamic-fog-band dynamic-fog-band-a" />
          <span className="dynamic-fog-band dynamic-fog-band-b" />
        </>
      ) : (
        <span className="dynamic-particles">
          {particles.map((pt, i) => (
            <i
              key={i}
              className={`dynamic-particle dynamic-${kind}${weather === 'storm' ? ' dynamic-drop-storm' : ''}`}
              style={{
                left: pt.left,
                top: pt.top,
                width: pt.size,
                height: kind === 'drop' ? `${14 + (i % 4) * 5}px` : pt.size,
                animationDelay: pt.delay,
                animationDuration: pt.duration,
                '--dyn-drift': pt.drift,
              } as CSSProperties}
            />
          ))}
        </span>
      )}
      <span className="dynamic-grain" />
    </div>
  );
}

/** A small living badge for the sidebar, only visible in Moodscape. */
export function DynamicSidebarCard() {
  const status = useDynamicStatus();
  return (
    <div className="dynamic-sidebar-card" aria-label={`Current Moodscape theme: ${status.variantName}`}>
      <span className="dynamic-sidebar-dots" aria-hidden="true">
        {[status.palette.primary, status.palette.accent, status.palette.surface].map((color) => (
          <i key={color} style={{ background: color }} />
        ))}
      </span>
      <span className="dynamic-sidebar-copy">
        <small>Moodscape · {status.sceneLabel}</small>
        <strong>{status.variantName}</strong>
        <span>{status.patternLabel} · {status.frameLabel}</span>
      </span>
    </div>
  );
}

/* --------------------------------------------------------------- theme gallery */

const PALETTE_SWATCHES: Array<{ key: keyof DynamicStatus['palette']; label: string }> = [
  { key: 'bg', label: 'Background' },
  { key: 'surface', label: 'Surface' },
  { key: 'text', label: 'Text' },
  { key: 'primary', label: 'Primary' },
  { key: 'accent', label: 'Accent' },
];

const GALLERY_FILTERS: Array<{ value: 'all' | DynamicPhase; label: string }> = [
  { value: 'all', label: 'All 100' },
  { value: 'dawn', label: 'Dawn' },
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'night', label: 'Night' },
];

/** A static scene preview using one variant's recipe, independent of the live theme. */
export function DynamicVariantPreview({ variant, mode }: { variant: DynamicVariant; mode: 'light' | 'dark' }) {
  const c = useMemo(() => sceneColorsFor(variant[mode], variant.phase, mode), [variant, mode]);
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const sky = `${id}-sky`;
  return (
    <figure className="dynamic-scene dynamic-gallery-scene" data-scene={variant.scene} data-frame={variant.frame}>
      <svg viewBox="0 0 360 240" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.skyTop} />
            <stop offset="56%" stopColor={c.skyMid} />
            <stop offset="100%" stopColor={c.skyLow} />
          </linearGradient>
        </defs>
        <rect width="360" height="240" fill={`url(#${sky})`} />
        <SceneArt kind={variant.scene} c={c} />
        <rect width="360" height="240" fill="none" stroke={c.line} strokeWidth="2" opacity="0.12" />
      </svg>
      <span className="dynamic-scene-frame" aria-hidden="true" />
    </figure>
  );
}

function DynamicGalleryCard({
  variant,
  current,
  mode,
}: {
  variant: DynamicVariant;
  current: boolean;
  mode: 'light' | 'dark';
}) {
  const typeStyle = { fontFamily: FONTS[variant.font].display };
  return (
    <article
      className={`dynamic-gallery-card${current ? ' is-current' : ''}`}
      data-shape={variant.shape}
      data-pattern={variant.pattern}
      data-variant-id={variant.id}
      data-current={current ? 'true' : undefined}
      aria-label={`${variant.name}${current ? ', current theme' : ''}`}
    >
      <div className="dynamic-gallery-thumb">
        <DynamicVariantPreview variant={variant} mode={mode} />
        {current && <span className="dynamic-gallery-current">Current</span>}
      </div>
      <div className="dynamic-gallery-copy">
        <div className="dynamic-gallery-heading">
          <h4 style={typeStyle}>{variant.name}</h4>
          <span>{variant.familyName} · {PHASE_LABELS[variant.phase]}</span>
        </div>
        <dl className="dynamic-gallery-meta">
          <div><dt>Scene</dt><dd>{SCENE_LABELS[variant.scene]}</dd></div>
          <div><dt>Backdrop</dt><dd>{PATTERN_LABELS[variant.pattern]}</dd></div>
          <div><dt>Frame</dt><dd>{FRAME_LABELS[variant.frame]}</dd></div>
          <div><dt>Shape</dt><dd>{SHAPE_LABELS[variant.shape]}</dd></div>
          <div><dt>Type</dt><dd>{FONTS[variant.font].label}</dd></div>
          <div><dt>Moment</dt><dd>{PHASE_LABELS[variant.phase]}</dd></div>
        </dl>
        <div className="dynamic-gallery-palettes">
          {(['light', 'dark'] as const).map((paletteMode) => {
            const palette = variant[paletteMode];
            const description = PALETTE_SWATCHES
              .map(({ key, label }) => `${label} ${palette[key]}`)
              .join(', ');
            return (
              <div className="dynamic-gallery-palette-row" key={paletteMode}>
                <span className="dynamic-gallery-palette-label">{paletteMode === 'light' ? 'Light' : 'Dark'}</span>
                <span
                  className="dynamic-gallery-swatches"
                  role="img"
                  aria-label={`${paletteMode === 'light' ? 'Light' : 'Dark'} palette: ${description}`}
                >
                  {PALETTE_SWATCHES.map(({ key, label }) => (
                    <i
                      key={key}
                      aria-hidden="true"
                      title={`${label} · ${palette[key]}`}
                      style={{ background: palette[key] }}
                    />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}

function DynamicGallery({ status }: { status: DynamicStatus }) {
  const [phase, setPhase] = useState<'all' | DynamicPhase>('all');
  const shown = useMemo(
    () => (phase === 'all' ? DYNAMIC_VARIANTS : DYNAMIC_VARIANTS.filter((variant) => variant.phase === phase)),
    [phase],
  );
  const phaseName = phase === 'all' ? '' : PHASE_LABELS[phase].toLowerCase();
  return (
    <section className="dynamic-gallery" aria-labelledby="dynamic-gallery-title">
      <div className="dynamic-gallery-head">
        <div>
          <span className="dynamic-kicker">The recipe shelf</span>
          <h3 id="dynamic-gallery-title">All {status.count} Moodscape themes</h3>
          <p className="dynamic-gallery-note">
            Every card is a complete recipe: its illustrated scene, backdrop, frame, corner language, typeface and both palettes. The one in use is marked Current.
          </p>
        </div>
        <div className="dynamic-gallery-filters" role="group" aria-label="Filter themes by time of day">
          {GALLERY_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              className={`dynamic-gallery-filter${phase === filter.value ? ' is-active' : ''}`}
              aria-pressed={phase === filter.value}
              onClick={() => setPhase(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      <p className="dynamic-gallery-count" role="status">
        Showing {shown.length} {phaseName ? `${phaseName} ` : ''}{shown.length === 1 ? 'theme' : 'themes'}
      </p>
      <div
        className="dynamic-gallery-grid"
        tabIndex={0}
        aria-label={`Scrollable Moodscape gallery, showing ${shown.length} themes`}
      >
        {shown.map((variant) => (
          <DynamicGalleryCard
            key={variant.id}
            variant={variant}
            current={variant.id === status.variantId}
            mode={status.mode}
          />
        ))}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- Settings UI */

const MOOD_NAMES: Record<number, string> = { 1: 'Low', 2: 'Tender', 3: 'Steady', 4: 'Warm', 5: 'Bright' };

export function DynamicSettingsPanel() {
  const status = useDynamicStatus();
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState<'city' | 'gps' | null>(null);
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 20000);
    return () => window.clearInterval(t);
  }, []);

  const holdLeft = Math.max(0, status.lockedUntil - now);
  const minutesLeft = Math.ceil(holdLeft / 60000);
  const locked = holdLeft > 0;

  async function applyCity() {
    const clean = city.trim();
    if (!clean) {
      setNotice('Type a city or town first.');
      return;
    }
    setBusy('city');
    setNotice('');
    const ok = await setDynamicWeatherCity(clean);
    setBusy(null);
    if (ok) {
      setNotice(`Weather now follows ${clean}.`);
      setCity('');
    } else {
      setNotice('That place could not be found. Try a nearby larger town.');
    }
  }

  async function applyLocation() {
    setBusy('gps');
    setNotice('');
    const result = await useDynamicPreciseLocation();
    setBusy(null);
    setNotice(result.ok ? 'Weather now follows your location.' : result.error ?? 'Location was not available.');
  }

  function resetPlace() {
    clearDynamicWeatherPlace();
    setNotice('Cleared the saved place. Moodscape will use an approximate location when it can.');
  }

  const manual = status.moodSource === 'manual';

  return (
    <div className="dynamic-panel">
      <div className="dynamic-panel-head">
        <div>
          <span className="dynamic-kicker">Moodscape · {status.count} complete recipes</span>
          <h3>{status.variantName}</h3>
          <p className="dynamic-panel-note">{status.note}</p>
        </div>
        <DynamicScene className="dynamic-panel-preview" showCaption={false} />
      </div>

      <div className="dynamic-meta-grid" aria-label="Current theme recipe">
        <span><small>Scene</small>{status.sceneLabel}</span>
        <span><small>Backdrop</small>{status.patternLabel}</span>
        <span><small>Frame</small>{status.frameLabel}</span>
        <span><small>Shape</small>{status.shapeLabel}</span>
        <span><small>Type</small>{status.fontLabel}</span>
        <span><small>Light</small>{status.mode === 'dark' ? 'Evening' : 'Daylight'}</span>
      </div>

      <div className="dynamic-factor-row" aria-label="What chose this theme">
        <span className="dynamic-factor">{status.phaseLabel}</span>
        <span className="dynamic-factor">{status.seasonLabel}</span>
        <span className="dynamic-factor">{status.weatherLabel}{status.temperatureText ? ` · ${status.temperatureText}` : ''}</span>
        <span className="dynamic-factor">Mood: {status.moodLabel}</span>
        <span className="dynamic-factor">{status.factors.dayType === 'weekend' ? 'Weekend' : 'Weekday'}</span>
        <span className="dynamic-factor">{status.count} themes in catalogue</span>
      </div>

      <div className="dynamic-hold-row">
        <div className={`dynamic-hold-dot ${locked ? 'is-locked' : 'is-ready'}`} aria-hidden="true" />
        <p>
          {locked
            ? `Holding this theme for ${minutesLeft} more ${minutesLeft === 1 ? 'minute' : 'minutes'}. Moodscape changes at most once every 10 minutes.`
            : 'The 10-minute hold is ready. This theme stays as long as it keeps fitting; when it no longer fits, a new one can take over.'}
        </p>
      </div>

      <div className="dynamic-controls-grid">
        <section className="dynamic-control" aria-labelledby="dynamic-mood-label">
          <div className="dynamic-control-head">
            <h4 id="dynamic-mood-label">Mood</h4>
            <span className="dynamic-control-status">
              {status.moodLoading ? 'Checking journal…' : manual ? 'Manual mood' : status.moodSource === 'journal' ? 'From your journal' : 'Default calm'}
            </span>
          </div>
          <MoodPicker
            value={manual ? status.mood : null}
            onChange={(value) => {
              setDynamicMood(value);
              setNotice(value ? `Mood set to ${MOOD_NAMES[value]}. A fitting theme is chosen when the 10-minute hold allows.` : 'Following your latest journal mood again.');
            }}
          />
          <p className="dynamic-control-help">
            {manual
              ? `Showing ${status.moodLabel}. Tap the same face again, or use the button below, to follow your journal.`
              : 'Moodscape reads the newest journal mood from the last seven days. Pick a face to nudge it yourself.'}
          </p>
          {manual && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setDynamicMood(null); setNotice('Following your latest journal mood again.'); }}>
              Follow journal mood
            </button>
          )}
        </section>

        <section className="dynamic-control" aria-labelledby="dynamic-weather-label">
          <div className="dynamic-control-head">
            <h4 id="dynamic-weather-label">Weather outside</h4>
            <span className="dynamic-control-status">
              {status.weatherLoading ? 'Updating…' : status.weatherUpdatedAt ? 'Updated just now' : 'Approximate'}
            </span>
          </div>
          <div className="dynamic-place-line">
            <span>{status.placeName}</span>
            <span>{status.weatherLabel}{status.temperatureText ? ` · ${status.temperatureText}` : ''}</span>
          </div>
          <div className="dynamic-city-row">
            <input
              type="text"
              className="input"
              placeholder="City or town"
              value={city}
              maxLength={80}
              aria-label="City for weather"
              onChange={(event) => setCity(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void applyCity(); } }}
            />
            <button type="button" className="btn btn-outline btn-sm" disabled={busy === 'city'} onClick={() => void applyCity()}>
              {busy === 'city' ? 'Finding…' : 'Set city'}
            </button>
          </div>
          <div className="dynamic-weather-actions">
            <button type="button" className="btn btn-outline btn-sm" disabled={busy === 'gps'} onClick={() => void applyLocation()}>
              {busy === 'gps' ? 'Locating…' : 'Use my location'}
            </button>
            {status.placeName !== 'Approximate location' && status.placeName !== 'Weather unknown' && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetPlace}>Reset place</button>
            )}
          </div>
          <p className="dynamic-control-help">
            Weather comes through a private same-origin helper. Moodscape uses an approximate connection location unless you set a city, and only asks your browser for a precise location when you press the button. It never calls a weather service from the page.
          </p>
        </section>
      </div>

      {notice && <p className="dynamic-notice" role="status">{notice}</p>}
      <p className="dynamic-panel-foot">
        Moodscape is one theme with 100 complete recipes: {status.count} distinct names, 20 illustrated scenes, 12 backdrops, 4 shape languages, 3 typefaces and 5 frame treatments, each with its own light and dark palette. It reacts to time, mood, weather, season, weekday and temperature, but never changes more than once every 10 minutes.
      </p>

      <DynamicGallery status={status} />
    </div>
  );
}
