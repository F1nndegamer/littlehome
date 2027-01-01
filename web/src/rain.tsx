/**
 * Cozy Rain theme assets: a rain-streaked window scene, an animated rain
 * atmosphere and small cloud ornaments. Purely decorative; shown only when
 * <html data-skin="rain"> is active (see the Cozy Rain CSS section).
 */

export function RainAtmosphere() {
  return (
    <div className="rain-atmosphere" aria-hidden="true">
      <span className="rain-streaks" />
      <span className="rain-streaks slow" />
      <span className="rain-shimmer" />
    </div>
  );
}

/** Little rain cloud for the sidebar corner. */
export function RainCloud() {
  return (
    <svg className="rain-side-cloud" viewBox="0 0 96 68" aria-hidden="true" focusable="false">
      <path d="M20 34 C10 34, 6 27, 10 21 C13 16, 19 16, 22 18 C25 10, 36 7, 44 12 C49 6, 62 7, 66 16 C76 15, 85 21, 83 29 C82 34, 76 36, 70 36 Z" fill="var(--rain-cloud)" stroke="var(--rain-cloud-edge)" strokeWidth="2" strokeLinejoin="round" />
      <g fill="none" stroke="var(--rain-cloud-drop)" strokeWidth="2.4" strokeLinecap="round" className="rain-cloud-drops">
        <path d="M27 44 C25 48, 25 51, 28 52 C31 51, 31 48, 29 44 Z" fill="var(--rain-cloud-drop)" stroke="none" />
        <path d="M46 45 C44 50, 44 54, 47 55 C50 54, 50 50, 48 45 Z" fill="var(--rain-cloud-drop)" stroke="none" />
        <path d="M65 43 C63 47, 63 50, 66 51 C69 50, 69 47, 67 43 Z" fill="var(--rain-cloud-drop)" stroke="none" />
      </g>
    </svg>
  );
}

/** The big windowsill illustration used on the dashboard hero and sign-in screen. */
export function RainScene() {
  return (
    <svg className="rain-scene" viewBox="0 0 340 200" aria-label="A rainy window with a warm mug and a glowing lantern" role="img">
      <defs>
        <linearGradient id="rain-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--rain-sky-a)" />
          <stop offset="100%" stopColor="var(--rain-sky-b)" />
        </linearGradient>
        <linearGradient id="rain-sill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--rain-frame)" />
          <stop offset="100%" stopColor="var(--rain-frame-shade)" />
        </linearGradient>
        <radialGradient id="rain-lamp-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--rain-lamp)" stopOpacity="0.75" />
          <stop offset="100%" stopColor="var(--rain-lamp)" stopOpacity="0" />
        </radialGradient>
        <clipPath id="rain-glass-clip">
          <path d="M78 151 V90 A92 92 0 0 1 262 90 V151 Z" />
        </clipPath>
      </defs>

      <ellipse cx="170" cy="190" rx="132" ry="8" fill="var(--rain-shadow)" opacity="0.22" />

      {/* the window */}
      <path d="M70 153 V90 A100 100 0 0 1 270 90 V153 Z" fill="var(--rain-frame)" stroke="var(--rain-frame-shade)" strokeWidth="2.5" strokeLinejoin="round" />
      <g clipPath="url(#rain-glass-clip)">
        <rect x="72" y="0" width="196" height="155" fill="url(#rain-sky)" />
        {/* soft clouds */}
        <g fill="var(--rain-cloud)" opacity="0.55">
          <ellipse cx="110" cy="48" rx="38" ry="15" />
          <ellipse cx="138" cy="40" rx="26" ry="13" />
          <ellipse cx="236" cy="36" rx="32" ry="12" />
          <ellipse cx="212" cy="42" rx="24" ry="11" />
        </g>
        {/* distant hills and rooftops */}
        <path d="M72 132 C104 112, 132 118, 156 128 C184 114, 220 116, 268 134 V156 H72 Z" fill="var(--rain-hill)" opacity="0.78" />
        <g fill="var(--rain-house)" opacity="0.9">
          <rect x="94" y="126" width="24" height="26" />
          <path d="M90 127 L106 114 L122 127 Z" />
          <rect x="126" y="132" width="18" height="20" />
          <path d="M123 133 L135 123 L147 133 Z" />
          <rect x="206" y="128" width="22" height="24" />
          <path d="M202 129 L217 117 L232 129 Z" />
        </g>
        <g fill="var(--rain-window)" opacity="0.95">
          <rect x="102" y="134" width="6" height="7" rx="1" />
          <rect x="214" y="136" width="6" height="7" rx="1" />
        </g>

        {/* rain falling outside */}
        <g stroke="var(--rain-drop)" strokeWidth="1.7" strokeLinecap="round" opacity="0.55" className="rain-falling">
          <path d="M94 34 L88 64" /><path d="M126 26 L120 58" /><path d="M160 38 L154 70" />
          <path d="M196 24 L190 54" /><path d="M230 42 L224 74" /><path d="M254 30 L248 60" />
          <path d="M112 76 L106 106" /><path d="M148 82 L142 112" /><path d="M214 78 L208 108" />
        </g>

        {/* droplets clinging to the glass */}
        <g fill="var(--rain-drop)" opacity="0.8">
          <path d="M90 84 C86 92, 87 96, 91 97 C95 96, 95 92, 92 84 Z" />
          <path d="M142 68 C138 76, 139 80, 143 81 C147 80, 147 76, 144 68 Z" />
          <path d="M188 94 C184 102, 185 106, 189 107 C193 106, 193 102, 190 94 Z" />
          <path d="M242 82 C238 90, 239 94, 243 95 C247 94, 247 90, 244 82 Z" />
          <circle cx="118" cy="112" r="2.6" /><circle cx="164" cy="102" r="2.2" />
          <circle cx="224" cy="116" r="2.4" /><circle cx="104" cy="118" r="1.8" />
        </g>
        {/* warm lamplight inside the room */}
        <circle cx="232" cy="86" r="44" fill="url(#rain-lamp-glow)" />
      </g>

      {/* mullions and frame highlight */}
      <path d="M170 0 V151 M78 96 H262" fill="none" stroke="var(--rain-frame)" strokeWidth="7" strokeLinecap="round" />
      <path d="M170 0 V151 M78 96 H262" fill="none" stroke="var(--rain-frame-shade)" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
      <path d="M76 90 A94 94 0 0 1 264 90" fill="none" stroke="var(--rain-frame-light)" strokeWidth="2.4" strokeLinecap="round" opacity="0.75" transform="translate(0 3)" />

      {/* windowsill */}
      <rect x="52" y="152" width="236" height="12" rx="6" fill="url(#rain-sill)" stroke="var(--rain-frame-shade)" strokeWidth="1.5" />
      <path d="M62 155 H278" stroke="var(--rain-frame-light)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />

      {/* little plant on the sill */}
      <g>
        <path d="M116 138 C110 128, 110 122, 114 118 C119 124, 120 130, 119 138 Z" fill="var(--rain-leaf)" />
        <path d="M119 138 C121 128, 127 123, 133 122 C131 130, 126 136, 121 139 Z" fill="var(--rain-leaf-2)" />
        <path d="M112 138 C106 133, 102 133, 99 136 C104 139, 109 140, 113 140 Z" fill="var(--rain-leaf)" />
        <path d="M108 150 L112 139 H128 L132 150 Z" fill="var(--rain-pot)" stroke="var(--rain-pot-shade)" strokeWidth="1.2" />
      </g>

      {/* steaming mug */}
      <g>
        <path d="M216 132 C227 131, 228 147, 218 147" fill="none" stroke="var(--rain-mug-shade)" strokeWidth="4" strokeLinecap="round" />
        <rect x="186" y="128" width="32" height="25" rx="6" fill="var(--rain-mug)" stroke="var(--rain-mug-shade)" strokeWidth="1.6" />
        <path d="M186 135 H218" stroke="var(--rain-mug-shade)" strokeWidth="1.4" opacity="0.65" />
        <ellipse cx="202" cy="128" rx="16" ry="3.6" fill="var(--rain-mug-shade)" opacity="0.75" />
        <g fill="none" stroke="var(--rain-steam)" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" className="rain-steam">
          <path d="M196 121 C191 112, 201 108, 196 97" />
          <path d="M207 121 C202 111, 212 105, 207 93" />
        </g>
      </g>

      {/* lantern on the right of the sill */}
      <g>
        <circle cx="246" cy="126" r="21" fill="url(#rain-lamp-glow)" />
        <rect x="239" y="128" width="14" height="18" rx="3" fill="var(--rain-lamp)" stroke="var(--rain-frame-shade)" strokeWidth="1.5" />
        <path d="M238 129 C240 121, 252 121, 254 129" fill="none" stroke="var(--rain-frame-shade)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M246 131 C243 136, 243 140, 246 141 C249 140, 249 136, 247 131 Z" fill="var(--rain-frame-light)" opacity="0.85" />
      </g>
    </svg>
  );
}

/** Hand-drawn drizzle divider for the dashboard greeting. */
export function RainDivider() {
  return (
    <svg className="rain-divider" viewBox="0 0 240 18" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <path d="M4 7 C 34 3, 62 11, 92 7 S 148 3, 176 8 S 218 10, 236 5" fill="none" stroke="var(--rain-divider)" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <g fill="var(--rain-divider)">
        <path d="M60 11 C58 14, 58 16, 60 17 C62 16, 62 14, 61 11 Z" opacity="0.75" />
        <path d="M118 12 C116 15, 116 17, 118 18 C120 17, 120 15, 119 12 Z" opacity="0.65" />
        <path d="M182 11 C180 14, 180 16, 182 17 C184 16, 184 14, 183 11 Z" opacity="0.75" />
      </g>
    </svg>
  );
}

/** Cloud ornament for page headers. */
export function RainHeadCloud() {
  return (
    <svg className="rain-head-cloud" viewBox="0 0 124 74" aria-hidden="true" focusable="false">
      <path d="M26 38 C10 38, 5 27, 12 20 C17 14, 26 14, 31 17 C36 8, 52 5, 62 12 C69 4, 86 5, 92 16 C106 15, 116 23, 113 32 C111 38, 103 40, 94 40 Z" fill="var(--rain-cloud)" stroke="var(--rain-cloud-edge)" strokeWidth="2" strokeLinejoin="round" />
      <g fill="var(--rain-cloud-drop)" className="rain-cloud-drops">
        <path d="M36 48 C33 54, 33 58, 37 59 C41 58, 41 54, 38 48 Z" />
        <path d="M60 50 C57 57, 57 61, 61 62 C65 61, 65 57, 62 50 Z" />
        <path d="M84 47 C81 53, 81 57, 85 58 C89 57, 89 53, 86 47 Z" />
      </g>
    </svg>
  );
}

/** Empty-state illustration: a small cloud over a puddle. */
export function RainEmptyArt() {
  return (
    <svg className="rain-empty-art" viewBox="0 0 100 68" aria-hidden="true" focusable="false">
      <ellipse cx="50" cy="60" rx="30" ry="5" fill="var(--rain-puddle)" opacity="0.55" />
      <ellipse cx="50" cy="60" rx="16" ry="2.4" fill="none" stroke="var(--rain-cloud-drop)" strokeWidth="1.4" opacity="0.7" />
      <path d="M26 32 C14 32, 10 23, 16 17 C20 12, 27 12, 31 15 C35 7, 49 5, 57 11 C63 4, 77 5, 82 14 C93 13, 101 20, 98 27 C96 32, 90 33, 83 33 Z" fill="var(--rain-cloud)" stroke="var(--rain-cloud-edge)" strokeWidth="2" strokeLinejoin="round" />
      <g fill="var(--rain-cloud-drop)">
        <path d="M34 40 C31 46, 31 50, 35 51 C39 50, 39 46, 36 40 Z" />
        <path d="M56 42 C53 49, 53 53, 57 54 C61 53, 61 49, 58 42 Z" />
        <path d="M76 39 C73 45, 73 49, 77 50 C81 49, 81 45, 78 39 Z" />
      </g>
    </svg>
  );
}
