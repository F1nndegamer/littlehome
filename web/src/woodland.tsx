/**
 * Cozy Woodland ornaments: inline SVG illustrations and small helpers.
 * All ornaments are aria-hidden and non-interactive. They are only shown
 * when <html data-skin="woodland"> is active (see the Woodland CSS section).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { getSkin, type SkinChoice } from './theme';

/** Current visual skin, kept in sync with the lh:skin event. */
export function useSkin(): SkinChoice {
  const [skin, setSkinState] = useState<SkinChoice>(() => (typeof document !== 'undefined' && document.documentElement.dataset.skin === 'woodland' ? 'woodland' : getSkin()));
  useEffect(() => {
    const onSkin = (e: Event) => setSkinState((e as CustomEvent).detail as SkinChoice);
    window.addEventListener('lh:skin', onSkin);
    return () => window.removeEventListener('lh:skin', onSkin);
  }, []);
  return skin;
}

/** Small leafy branch that frames headings. */
export function BranchSprig({ className = '' }: { className?: string }) {
  return (
    <svg className={`wd-orn wd-branch ${className}`} viewBox="0 0 150 44" aria-hidden="true" focusable="false">
      <path d="M4 36 C 34 34, 72 26, 146 8" fill="none" stroke="var(--wd-branch)" strokeWidth="2.4" strokeLinecap="round" />
      <g fill="var(--wd-leaf)">
        <ellipse cx="30" cy="24" rx="11" ry="4.6" transform="rotate(-38 30 24)" />
        <ellipse cx="48" cy="34" rx="10" ry="4.4" transform="rotate(-8 48 34)" />
        <ellipse cx="66" cy="18" rx="12" ry="5" transform="rotate(-42 66 18)" />
        <ellipse cx="86" cy="27" rx="10" ry="4.2" transform="rotate(-12 86 27)" />
        <ellipse cx="104" cy="11" rx="11" ry="4.6" transform="rotate(-44 104 11)" />
        <ellipse cx="124" cy="17" rx="9" ry="4" transform="rotate(-18 124 17)" />
      </g>
      <g fill="var(--wd-leaf-2)">
        <ellipse cx="39" cy="15" rx="8" ry="3.6" transform="rotate(-52 39 15)" />
        <ellipse cx="77" cy="11" rx="9" ry="3.8" transform="rotate(-50 77 11)" />
        <ellipse cx="114" cy="6" rx="8" ry="3.4" transform="rotate(-56 114 6)" />
      </g>
      <g fill="var(--wd-berry)">
        <circle cx="57" cy="28" r="2.4" />
        <circle cx="96" cy="21" r="2.4" />
        <circle cx="134" cy="9" r="2.2" />
      </g>
    </svg>
  );
}

/** Little mushroom with a leafy base. */
export function Mushroom({ className = '' }: { className?: string }) {
  return (
    <svg className={`wd-orn wd-mushroom ${className}`} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d="M18 30 C18 40, 17 43, 16 45 H32 C31 43, 30 40, 30 30 Z" fill="var(--wd-cream)" stroke="var(--wd-branch)" strokeWidth="1.6" />
      <path d="M6 29 C7 14, 18 6, 24 6 C30 6, 41 14, 42 29 C36 32, 12 32, 6 29 Z" fill="var(--wd-terracotta)" stroke="var(--wd-branch)" strokeWidth="1.6" />
      <g fill="var(--wd-cream)">
        <ellipse cx="18" cy="17" rx="3.2" ry="2.4" />
        <ellipse cx="29" cy="13" rx="2.8" ry="2.2" />
        <ellipse cx="34" cy="22" rx="3" ry="2.2" />
        <ellipse cx="22" cy="25" rx="2.4" ry="1.8" />
        <ellipse cx="12" cy="25" rx="2" ry="1.6" />
      </g>
      <path d="M8 44 C 14 40, 18 41, 22 44 C 26 40, 33 40, 40 44" fill="none" stroke="var(--wd-leaf)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Hanging ivy for the sidebar top corner. */
export function HangingPlant() {
  return (
    <svg className="wd-orn wd-hanging" viewBox="0 0 120 150" aria-hidden="true" focusable="false">
      <path d="M10 2 C 22 34, 16 70, 26 104" fill="none" stroke="var(--wd-branch)" strokeWidth="2" strokeLinecap="round" />
      <path d="M42 2 C 38 40, 52 76, 46 132" fill="none" stroke="var(--wd-branch)" strokeWidth="2" strokeLinecap="round" />
      <g fill="var(--wd-leaf)">
        <ellipse cx="22" cy="22" rx="11" ry="4.6" transform="rotate(32 22 22)" />
        <ellipse cx="28" cy="48" rx="12" ry="5" transform="rotate(-28 28 48)" />
        <ellipse cx="22" cy="74" rx="10" ry="4.2" transform="rotate(30 22 74)" />
        <ellipse cx="30" cy="96" rx="9" ry="4" transform="rotate(-24 30 96)" />
        <ellipse cx="44" cy="30" rx="11" ry="4.8" transform="rotate(-34 44 30)" />
        <ellipse cx="50" cy="58" rx="12" ry="5" transform="rotate(28 50 58)" />
        <ellipse cx="46" cy="88" rx="10" ry="4.2" transform="rotate(-30 46 88)" />
        <ellipse cx="48" cy="118" rx="9" ry="3.8" transform="rotate(26 48 118)" />
      </g>
      <g fill="var(--wd-leaf-2)">
        <ellipse cx="12" cy="36" rx="8" ry="3.4" transform="rotate(44 12 36)" />
        <ellipse cx="60" cy="44" rx="9" ry="3.8" transform="rotate(-50 60 44)" />
        <ellipse cx="38" cy="104" rx="8" ry="3.4" transform="rotate(40 38 104)" />
      </g>
    </svg>
  );
}

/** Soft glowing fireflies (pure decoration). */
export function Fireflies({ count = 7 }: { count?: number }) {
  const dots = [
    { l: '8%', t: '18%', d: '0s' }, { l: '22%', t: '64%', d: '1.4s' }, { l: '38%', t: '12%', d: '2.2s' },
    { l: '54%', t: '74%', d: '0.7s' }, { l: '68%', t: '26%', d: '1.9s' }, { l: '82%', t: '58%', d: '2.8s' },
    { l: '92%', t: '20%', d: '1.1s' }, { l: '14%', t: '40%', d: '3.1s' },
  ].slice(0, count);
  return (
    <div className="wd-orn wd-fireflies" aria-hidden="true">
      {dots.map((d, i) => <i key={i} style={{ left: d.l, top: d.t, animationDelay: d.d }} />)}
    </div>
  );
}

/** Hand-drawn wavy separator. */
export function WoodlandDivider() {
  return (
    <svg className="wd-orn wd-divider-svg" viewBox="0 0 240 16" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <path d="M2 9 C 22 2, 38 14, 58 8 S 96 2, 116 9 S 154 15, 174 8 S 212 3, 238 9" fill="none" stroke="var(--wd-branch)" strokeWidth="1.7" strokeLinecap="round" opacity="0.65" />
      <ellipse cx="120" cy="8" rx="7" ry="3" fill="var(--wd-leaf)" />
      <ellipse cx="134" cy="10" rx="5.5" ry="2.4" fill="var(--wd-leaf-2)" />
    </svg>
  );
}

/** Small botanical cluster for empty states. */
export function EmptyBotanical() {
  return (
    <svg className="wd-orn wd-empty-botanical" viewBox="0 0 90 54" aria-hidden="true" focusable="false">
      <MushroomNested />
      <g fill="none" stroke="var(--wd-branch)" strokeWidth="2" strokeLinecap="round">
        <path d="M56 46 C 58 34, 62 26, 70 18" />
        <path d="M62 46 C 66 38, 74 32, 84 30" />
      </g>
      <g fill="var(--wd-leaf)">
        <ellipse cx="72" cy="16" rx="9" ry="4" transform="rotate(-42 72 16)" />
        <ellipse cx="82" cy="28" rx="8" ry="3.6" transform="rotate(-18 82 28)" />
        <ellipse cx="64" cy="28" rx="7" ry="3.2" transform="rotate(-64 64 28)" />
      </g>
      <g fill="var(--wd-flower)">
        <circle cx="28" cy="36" r="3" /><circle cx="33" cy="32" r="3" /><circle cx="34" cy="38" r="3" /><circle cx="28" cy="42" r="3" /><circle cx="23" cy="38" r="3" />
        <circle cx="30.5" cy="37" r="2.2" fill="var(--wd-gold)" />
      </g>
    </svg>
  );
}

function MushroomNested() {
  return (
    <g transform="translate(22 20) scale(0.72)">
      <path d="M18 30 C18 40, 17 43, 16 45 H32 C31 43, 30 40, 30 30 Z" fill="var(--wd-cream)" stroke="var(--wd-branch)" strokeWidth="1.6" />
      <path d="M6 29 C7 14, 18 6, 24 6 C30 6, 41 14, 42 29 C36 32, 12 32, 6 29 Z" fill="var(--wd-terracotta)" stroke="var(--wd-branch)" strokeWidth="1.6" />
      <g fill="var(--wd-cream)"><ellipse cx="18" cy="17" rx="3.2" ry="2.4" /><ellipse cx="29" cy="13" rx="2.8" ry="2.2" /><ellipse cx="34" cy="22" rx="3" ry="2.2" /></g>
    </g>
  );
}

/** The dashboard hero: a generous treehouse in a woodland clearing. */
export function TreehouseScene() {
  return (
    <svg className="wd-orn wd-treehouse" viewBox="0 0 340 200" aria-label="Illustration of a cozy treehouse in a woodland clearing" role="img">
      <defs>
        <radialGradient id="wd-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--wd-gold)" stopOpacity="0.85" />
          <stop offset="100%" stopColor="var(--wd-gold)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wd-hill1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--wd-hill-a)" />
          <stop offset="100%" stopColor="var(--wd-hill-b)" />
        </linearGradient>
        <linearGradient id="wd-canopy" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--wd-canopy-a)" />
          <stop offset="100%" stopColor="var(--wd-canopy-b)" />
        </linearGradient>
      </defs>
      <circle cx="286" cy="44" r="46" fill="url(#wd-sun)" />
      <circle cx="286" cy="44" r="17" fill="var(--wd-gold)" opacity="0.75" />
      <g fill="none" stroke="var(--wd-bird)" strokeWidth="1.8" strokeLinecap="round" opacity="0.75">
        <path d="M44 42 q 6 -6 12 0 q 6 -6 12 0" />
        <path d="M82 28 q 5 -5 10 0 q 5 -5 10 0" />
      </g>
      <path d="M0 168 C 50 138, 96 150, 140 160 C 190 142, 250 138, 340 164 L 340 200 L 0 200 Z" fill="url(#wd-hill1)" />
      <path d="M0 184 C 70 166, 140 176, 200 184 C 250 174, 300 174, 340 186 L 340 200 L 0 200 Z" fill="var(--wd-hill-b)" opacity="0.85" />
      <g>
        <path d="M160 168 C 164 140, 156 108, 160 78 L 184 78 C 188 108, 180 140, 186 168 Z" fill="var(--wd-trunk)" />
        <g fill="none" stroke="var(--wd-trunk-shade)" strokeWidth="1.6" strokeLinecap="round" opacity="0.6">
          <path d="M168 160 C 170 138, 166 112, 168 92" />
          <path d="M176 152 C 178 132, 174 108, 176 88" />
        </g>
        <ellipse cx="172" cy="70" rx="86" ry="52" fill="url(#wd-canopy)" />
        <ellipse cx="118" cy="78" rx="48" ry="34" fill="url(#wd-canopy)" />
        <ellipse cx="232" cy="80" rx="50" ry="34" fill="url(#wd-canopy)" />
        <ellipse cx="172" cy="42" rx="52" ry="32" fill="url(#wd-canopy)" />
        <g fill="var(--wd-leaf-2)" opacity="0.75">
          <ellipse cx="122" cy="56" rx="12" ry="5" transform="rotate(-28 122 56)" />
          <ellipse cx="212" cy="50" rx="13" ry="5.4" transform="rotate(22 212 50)" />
          <ellipse cx="246" cy="76" rx="11" ry="4.6" transform="rotate(-14 246 76)" />
          <ellipse cx="96" cy="82" rx="10" ry="4.2" transform="rotate(24 96 82)" />
          <ellipse cx="166" cy="26" rx="10" ry="4.2" transform="rotate(-8 166 26)" />
        </g>
        <g fill="var(--wd-flower)" opacity="0.9">
          <circle cx="140" cy="44" r="2.4" /><circle cx="200" cy="72" r="2.2" /><circle cx="110" cy="70" r="2.2" /><circle cx="238" cy="62" r="2" />
        </g>
        <g>
          <path d="M136 118 L 172 96 L 208 118 Z" fill="var(--wd-roof)" />
          <path d="M133 118 H 211" stroke="var(--wd-branch)" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="146" y="118" width="52" height="44" rx="3" fill="var(--wd-cream)" stroke="var(--wd-branch)" strokeWidth="1.8" />
          <rect x="164" y="134" width="16" height="28" rx="2" fill="var(--wd-branch)" />
          <rect x="154" y="126" width="14" height="13" rx="2" fill="var(--wd-window)" stroke="var(--wd-branch)" strokeWidth="1.4" />
          <path d="M161 126 V 139 M154 132.5 H 168" stroke="var(--wd-branch)" strokeWidth="1" />
          <rect x="180" y="126" width="11" height="13" rx="2" fill="var(--wd-window)" stroke="var(--wd-branch)" strokeWidth="1.4" />
          <circle cx="180" cy="171" r="0" />
          <rect x="152" y="128" width="6" height="10" rx="3" fill="var(--wd-terracotta)" />
          <path d="M138 162 C 138 156, 144 152, 150 152 L 150 162 Z" fill="var(--wd-leaf)" />
        </g>
        <path d="M188 112 C 196 100, 206 98, 212 106" fill="none" stroke="var(--wd-branch)" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g>
        <ellipse cx="64" cy="176" rx="22" ry="7" fill="var(--wd-hill-b)" opacity="0.6" />
        <circle cx="64" cy="164" r="20" fill="var(--wd-canopy-b)" />
        <circle cx="50" cy="172" r="13" fill="var(--wd-canopy-b)" />
        <circle cx="78" cy="172" r="13" fill="var(--wd-canopy-b)" />
        <rect x="61" y="176" width="6" height="12" rx="2" fill="var(--wd-trunk)" />
      </g>
      <g>
        <ellipse cx="276" cy="180" rx="26" ry="7" fill="var(--wd-hill-b)" opacity="0.55" />
        <path d="M270 188 L 284 146 L 298 188 Z" fill="var(--wd-canopy-b)" />
        <path d="M274 168 L 284 140 L 294 168 Z" fill="var(--wd-canopy-a)" />
        <rect x="282" y="186" width="5" height="10" rx="2" fill="var(--wd-trunk)" />
      </g>
      <g transform="translate(96 168) scale(0.5)"><MushroomNested /></g>
      <g transform="translate(226 170) scale(0.42)"><MushroomNested /></g>
      <g fill="var(--wd-flower)">
        <circle cx="112" cy="184" r="2.6" /><circle cx="118" cy="181" r="2.2" /><circle cx="106" cy="181" r="2.2" />
        <circle cx="214" cy="182" r="2.4" /><circle cx="248" cy="186" r="2.2" />
      </g>
      <g fill="var(--wd-gold)"><circle cx="30" cy="150" r="1.6" /><circle cx="310" cy="120" r="1.6" /><circle cx="262" cy="100" r="1.4" /></g>
    </svg>
  );
}

/** Wooden sign wrapper used for the page title in Woodland. */
export function SignTitle({ children }: { children: ReactNode }) {
  return <span className="wd-sign">{children}</span>;
}
