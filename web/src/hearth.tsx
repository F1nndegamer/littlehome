export function HearthAtmosphere() {
  return (
    <div className="hearth-atmosphere" aria-hidden="true">
      <span className="hearth-glow" />
      <span className="hearth-embers hearth-embers-a" />
      <span className="hearth-embers hearth-embers-b" />
    </div>
  );
}

export function HearthPendant() {
  return (
    <svg className="hearth-pendant" viewBox="0 0 96 126" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="hearth-pendant-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--hearth-bulb)" stopOpacity="0.55" />
          <stop offset="55%" stopColor="var(--hearth-flame-a)" stopOpacity="0.2" />
          <stop offset="100%" stopColor="var(--hearth-flame-a)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M56 0 V43" stroke="var(--hearth-brass-dark)" strokeWidth="2" />
      <circle cx="56" cy="43" r="4" fill="var(--hearth-brass-dark)" />
      <circle cx="56" cy="69" r="28" fill="url(#hearth-pendant-glow)" />
      <path
        d="M36 56 C 38 46, 48 42, 56 42 C 64 42, 74 46, 76 56 L82 68 H30 Z"
        fill="var(--hearth-brass)"
        stroke="var(--hearth-brass-dark)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M35 58 H77" stroke="var(--hearth-brass-dark)" strokeWidth="1.2" opacity="0.55" />
      <rect x="45" y="68" width="22" height="4" rx="2" fill="var(--hearth-brass-dark)" />
      <path d="M49 72 C 47 79, 49 85, 56 87 C 63 85, 65 79, 63 72 Z" fill="var(--hearth-bulb)" />
      <path d="M52 74 C 51 78, 52 81, 56 82 C 60 81, 61 78, 60 74 Z" fill="var(--hearth-steam)" opacity="0.55" />
    </svg>
  );
}

export function HearthShelf() {
  return (
    <svg className="hearth-shelf" viewBox="0 0 236 48" aria-hidden="true" focusable="false">
      {/* books */}
      <rect x="28" y="27" width="31" height="6" rx="1.5" fill="var(--hearth-book-a)" />
      <rect x="33" y="21" width="24" height="6" rx="1.5" fill="var(--hearth-book-b)" />
      <rect x="30" y="32" width="29" height="4" rx="1.5" fill="var(--hearth-book-c)" />
      <path d="M35 24 H54 M31 30 H55" stroke="var(--hearth-shelf-edge)" strokeWidth="0.7" opacity="0.45" />
      {/* potted sprig */}
      <path d="M92 26 C 90 18, 89 14, 84 10 C 90 12, 93 17, 93 22" fill="var(--hearth-plant)" />
      <path d="M95 25 C 96 17, 99 12, 104 10 C 101 15, 99 20, 98 25" fill="var(--hearth-plant)" />
      <path d="M94 27 V18" stroke="var(--hearth-plant-dark)" strokeWidth="1.3" />
      <rect x="86" y="25" width="16" height="11" rx="2.5" fill="var(--hearth-pot)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <rect x="85" y="24" width="18" height="4" rx="1.5" fill="var(--hearth-pot)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      {/* mug with steam */}
      <path d="M153 27 C 159 27, 159 35, 154 35" fill="none" stroke="var(--hearth-mug-shade)" strokeWidth="2" />
      <rect x="137" y="26" width="17" height="12" rx="3" fill="var(--hearth-mug)" stroke="var(--hearth-mug-shade)" strokeWidth="1.2" />
      <path d="M142 22 C 140 19, 144 17, 142 13 M148 22 C 146 19, 150 17, 148 14" fill="none" stroke="var(--hearth-steam)" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
      {/* candle */}
      <circle cx="174" cy="16" r="10" fill="var(--hearth-bulb)" opacity="0.16" />
      <rect x="168" y="22" width="12" height="14" rx="2.5" fill="var(--hearth-candle)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <path d="M174 22 V19" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <path d="M174 11 C 170.5 15.5, 171.5 19, 174 20 C 176.5 19, 177.5 15.5, 174 11 Z" fill="var(--hearth-flame-a)" />
      <path d="M174 14.5 C 172.5 16.8, 173 18.5, 174 19 C 175 18.5, 175.5 16.8, 174 14.5 Z" fill="var(--hearth-flame-b)" />
      {/* small framed print */}
      <rect x="196" y="13" width="24" height="23" rx="2" fill="var(--hearth-frame)" stroke="var(--hearth-frame-edge)" strokeWidth="1.4" />
      <rect x="199" y="16" width="18" height="17" rx="1" fill="var(--hearth-sky-b)" />
      <circle cx="211" cy="21" r="3" fill="var(--hearth-sun)" />
      <path d="M199 30 C 203 26, 207 27, 211 30 C 214 27, 216 28, 217 30 V33 H199 Z" fill="var(--hearth-hill)" />
      {/* mantel shelf */}
      <rect x="4" y="36" width="228" height="8" rx="3" fill="var(--hearth-shelf)" stroke="var(--hearth-shelf-edge)" strokeWidth="1.3" />
      <path d="M10 38 H226" stroke="var(--hearth-frame)" strokeWidth="1" opacity="0.22" />
    </svg>
  );
}

export function HearthDivider() {
  return (
    <svg className="hearth-divider" viewBox="0 0 240 18" aria-hidden="true" focusable="false">
      <path
        d="M4 11 C 34 6, 62 14, 92 10 S 136 5, 156 10 S 206 14, 236 8"
        fill="none"
        stroke="var(--hearth-divider)"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path d="M120 2 C 115.5 8.5, 116.8 13, 120 15.5 C 123.2 13, 124.5 8.5, 120 2 Z" fill="var(--hearth-flame-a)" />
      <path d="M120 7.8 C 118.4 10.2, 119 12, 120 12.8 C 121 12, 121.6 10.2, 120 7.8 Z" fill="var(--hearth-flame-b)" />
      <circle cx="104" cy="10" r="1.6" fill="var(--hearth-divider)" />
      <circle cx="136" cy="10" r="1.6" fill="var(--hearth-divider)" />
      <path d="M92 10 l 2.4 -2.4 l 2.4 2.4 l -2.4 2.4 Z" fill="var(--hearth-ember)" opacity="0.8" />
      <path d="M146 10 l 2.4 -2.4 l 2.4 2.4 l -2.4 2.4 Z" fill="var(--hearth-ember)" opacity="0.8" />
    </svg>
  );
}

export function HearthHeadMantel() {
  return (
    <svg className="hearth-head-art" viewBox="0 0 156 86" aria-hidden="true" focusable="false">
      {/* books */}
      <rect x="24" y="57" width="34" height="7" rx="1.6" fill="var(--hearth-book-a)" />
      <rect x="29" y="50" width="27" height="7" rx="1.6" fill="var(--hearth-book-b)" />
      <rect x="26" y="63" width="32" height="5" rx="1.6" fill="var(--hearth-book-c)" />
      <path d="M31 53.5 H52 M27.5 60.5 H55" stroke="var(--hearth-shelf-edge)" strokeWidth="0.8" opacity="0.45" />
      {/* mug */}
      <path d="M58 53 C 64 53, 64 61, 59 61" fill="none" stroke="var(--hearth-mug-shade)" strokeWidth="2" />
      <rect x="43" y="52" width="16" height="12" rx="3" fill="var(--hearth-mug)" stroke="var(--hearth-mug-shade)" strokeWidth="1.2" />
      <path d="M48 48 C 46 45, 50 43, 48 39 M54 48 C 52 45, 56 43, 54 40" fill="none" stroke="var(--hearth-steam)" strokeWidth="1.2" strokeLinecap="round" opacity="0.75" />
      {/* candle */}
      <circle cx="85" cy="38" r="12" fill="var(--hearth-bulb)" opacity="0.16" />
      <rect x="78" y="45" width="14" height="22" rx="3" fill="var(--hearth-candle)" stroke="var(--hearth-shelf-edge)" strokeWidth="1.1" />
      <path d="M85 45 V41" stroke="var(--hearth-shelf-edge)" strokeWidth="1.1" />
      <path d="M85 32 C 80.8 37.2, 82 41.4, 85 42.6 C 88 41.4, 89.2 37.2, 85 32 Z" fill="var(--hearth-flame-a)" />
      <path d="M85 36.2 C 83.2 38.8, 83.8 40.8, 85 41.4 C 86.2 40.8, 86.8 38.8, 85 36.2 Z" fill="var(--hearth-flame-b)" />
      {/* plant */}
      <path d="M126 54 C 124 43, 122 37, 115 31 C 123 34, 128 41, 128 50" fill="var(--hearth-plant)" />
      <path d="M129 54 C 130 42, 134 35, 141 32 C 137 38, 134 46, 133 54" fill="var(--hearth-plant)" />
      <path d="M128 56 V42" stroke="var(--hearth-plant-dark)" strokeWidth="1.5" />
      <rect x="118" y="54" width="20" height="13" rx="3" fill="var(--hearth-pot)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <rect x="116" y="52" width="24" height="5" rx="1.8" fill="var(--hearth-pot)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      {/* mantel */}
      <rect x="6" y="67" width="144" height="9" rx="3.5" fill="var(--hearth-shelf)" stroke="var(--hearth-shelf-edge)" strokeWidth="1.4" />
      <path d="M14 69.5 H142" stroke="var(--hearth-frame)" strokeWidth="1.1" opacity="0.24" />
    </svg>
  );
}

export function HearthEmptyArt() {
  return (
    <svg viewBox="0 0 100 70" aria-hidden="true" focusable="false">
      <path d="M63 32 C 72 32, 72 44, 64 44" fill="none" stroke="var(--hearth-mug-shade)" strokeWidth="3" />
      <rect x="37" y="27" width="28" height="23" rx="6" fill="var(--hearth-mug)" stroke="var(--hearth-mug-shade)" strokeWidth="1.8" />
      <path d="M45 21 C 42 17, 47 14, 44 9 M53 21 C 50 17, 55 14, 52 10" fill="none" stroke="var(--hearth-steam)" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <rect x="22" y="51" width="56" height="9" rx="2.5" fill="var(--hearth-book-a)" />
      <rect x="28" y="43" width="45" height="8" rx="2.5" fill="var(--hearth-book-b)" />
      <rect x="19" y="60" width="62" height="7" rx="2.5" fill="var(--hearth-book-c)" />
      <path d="M30 47.5 H69 M24 55.5 H73" stroke="var(--hearth-shelf-edge)" strokeWidth="0.9" opacity="0.4" />
    </svg>
  );
}

export function HearthScene() {
  return (
    <svg className="hearth-scene" viewBox="0 0 340 200" role="img" aria-label="A cozy fireplace nook with a wingback armchair, a mug on a side table, string lights and a sunset window">
      <defs>
        <linearGradient id="hearth-wall-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--hearth-wall-a)" />
          <stop offset="100%" stopColor="var(--hearth-wall-b)" />
        </linearGradient>
        <linearGradient id="hearth-floor-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--hearth-floor-a)" />
          <stop offset="100%" stopColor="var(--hearth-floor-b)" />
        </linearGradient>
        <linearGradient id="hearth-sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--hearth-sky-a)" />
          <stop offset="100%" stopColor="var(--hearth-sky-b)" />
        </linearGradient>
        <linearGradient id="hearth-chair-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--hearth-chair-a)" />
          <stop offset="100%" stopColor="var(--hearth-chair-b)" />
        </linearGradient>
        <radialGradient id="hearth-fire-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--hearth-fire-glow)" stopOpacity="0.55" />
          <stop offset="55%" stopColor="var(--hearth-fire-glow)" stopOpacity="0.2" />
          <stop offset="100%" stopColor="var(--hearth-fire-glow)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hearth-lamp-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--hearth-bulb)" stopOpacity="0.42" />
          <stop offset="100%" stopColor="var(--hearth-bulb)" stopOpacity="0" />
        </radialGradient>
        <clipPath id="hearth-window-clip">
          <rect x="30" y="35" width="76" height="80" rx="5" />
        </clipPath>
      </defs>

      {/* room shell */}
      <rect width="340" height="200" rx="24" fill="url(#hearth-wall-grad)" />
      <g fill="var(--hearth-wall-dot)" opacity="0.2">
        <circle cx="120" cy="26" r="2" /><circle cx="148" cy="26" r="2" /><circle cx="176" cy="26" r="2" />
        <circle cx="134" cy="42" r="2" /><circle cx="162" cy="42" r="2" /><circle cx="190" cy="42" r="2" />
        <circle cx="120" cy="58" r="2" /><circle cx="148" cy="58" r="2" /><circle cx="176" cy="58" r="2" />
      </g>
      <path d="M0 168 C 70 160, 160 165, 340 166 V200 H0 Z" fill="url(#hearth-floor-grad)" />
      <path d="M0 168 C 70 160, 160 165, 340 166" fill="none" stroke="var(--hearth-shelf-edge)" strokeWidth="1.4" opacity="0.35" />
      <ellipse cx="178" cy="183" rx="146" ry="11" fill="var(--hearth-rug)" opacity="0.72" />
      <ellipse cx="178" cy="183" rx="128" ry="7.5" fill="none" stroke="var(--hearth-rug-line)" strokeWidth="1.2" strokeDasharray="6 5" opacity="0.6" />
      <ellipse cx="170" cy="190" rx="132" ry="8" fill="var(--hearth-shadow)" opacity="0.22" />

      {/* string lights */}
      <path d="M0 13 C 58 34, 112 30, 168 15 S 288 30, 340 12" fill="none" stroke="var(--hearth-wire)" strokeWidth="1.3" opacity="0.65" />
      <g fill="var(--hearth-bulb)">
        <circle cx="34" cy="22" r="5" opacity="0.18" /><circle cx="34" cy="22" r="2.1" />
        <circle cx="72" cy="28" r="5" opacity="0.18" /><circle cx="72" cy="28" r="2.1" />
        <circle cx="110" cy="27" r="5" opacity="0.18" /><circle cx="110" cy="27" r="2.1" />
        <circle cx="150" cy="20" r="5" opacity="0.18" /><circle cx="150" cy="20" r="2.1" />
        <circle cx="196" cy="19" r="5" opacity="0.18" /><circle cx="196" cy="19" r="2.1" />
        <circle cx="238" cy="23" r="5" opacity="0.18" /><circle cx="238" cy="23" r="2.1" />
        <circle cx="278" cy="24" r="5" opacity="0.18" /><circle cx="278" cy="24" r="2.1" />
        <circle cx="316" cy="19" r="5" opacity="0.18" /><circle cx="316" cy="19" r="2.1" />
      </g>

      {/* window with sunset */}
      <rect x="24" y="29" width="88" height="92" rx="8" fill="var(--hearth-frame)" stroke="var(--hearth-frame-edge)" strokeWidth="2.4" />
      <g clipPath="url(#hearth-window-clip)">
        <rect x="30" y="35" width="76" height="80" fill="url(#hearth-sky-grad)" />
        <circle cx="88" cy="55" r="11" fill="var(--hearth-sun)" opacity="0.9" />
        <g fill="var(--hearth-star)">
          <circle cx="43" cy="46" r="1.1" opacity="0.8" /><circle cx="55" cy="55" r="0.9" opacity="0.65" />
          <circle cx="66" cy="44" r="1" opacity="0.75" /><circle cx="45" cy="63" r="0.9" opacity="0.6" />
        </g>
        <path d="M30 98 C 50 82, 68 90, 84 100 C 96 90, 104 92, 108 96 V116 H30 Z" fill="var(--hearth-hill)" />
        <path d="M30 108 C 56 100, 80 104, 108 108 V118 H30 Z" fill="var(--hearth-hill-2)" />
        <path d="M30 116 C 56 111, 82 113, 108 117 V122 H30 Z" fill="var(--hearth-plant-dark)" opacity="0.8" />
      </g>
      <path d="M68 35 V115 M30 77 H106" stroke="var(--hearth-frame-edge)" strokeWidth="3" opacity="0.82" />
      {/* curtains */}
      <path d="M15 27 C 20 52, 13 76, 22 104 L31 104 C 24 76, 29 52, 26 27 Z" fill="var(--hearth-curtain)" />
      <path d="M114 27 C 108 52, 115 76, 106 104 L97 104 C 104 76, 99 52, 102 27 Z" fill="var(--hearth-curtain)" />
      <path d="M20 30 C 23 55, 18 78, 24 100 M108 30 C 104 55, 109 78, 103 100" fill="none" stroke="var(--hearth-frame)" strokeWidth="1" opacity="0.25" />
      <rect x="11" y="24" width="112" height="6" rx="3" fill="var(--hearth-frame-edge)" />
      {/* windowsill plant */}
      <path d="M96 118 V104 M96 110 C 90 108, 88 104, 88 99 C 93 101, 96 105, 96 108 M96 112 C 102 110, 104 106, 105 101 C 100 103, 97 107, 96 110" fill="none" stroke="var(--hearth-plant)" strokeWidth="2" strokeLinecap="round" />
      <path d="M92 118 H100 L98.5 128 H93.5 Z" fill="var(--hearth-pot)" stroke="var(--hearth-frame-edge)" strokeWidth="1" />

      {/* fireplace */}
      <circle cx="236" cy="140" r="62" fill="url(#hearth-fire-glow)" />
      <rect x="178" y="80" width="114" height="88" rx="4" fill="var(--hearth-brick)" stroke="var(--hearth-brick-edge)" strokeWidth="2.2" />
      <g stroke="var(--hearth-brick-edge)" strokeWidth="1" opacity="0.35">
        <path d="M178 100 H292 M178 120 H198 M270 120 H292 M178 140 H198 M270 140 H292 M178 158 H198 M270 158 H292" />
        <path d="M198 80 V100 M222 80 V101 M248 80 V101 M272 80 V100 M186 100 V120 M284 100 V120 M186 140 V158 M284 140 V158 M198 158 V168 M270 158 V168" />
      </g>
      <rect x="172" y="168" width="126" height="8" rx="3.5" fill="var(--hearth-hearth-base)" stroke="var(--hearth-brick-edge)" strokeWidth="1.4" />
      <path d="M202 166 V126 C 202 108, 216 98, 234 98 C 252 98, 266 108, 266 126 V166 Z" fill="var(--hearth-firebox)" stroke="var(--hearth-brick-edge)" strokeWidth="2.6" />
      <path d="M208 166 V128 C 208 113, 220 105, 234 105 C 248 105, 260 113, 260 128 V166 Z" fill="none" stroke="var(--hearth-brick-edge)" strokeWidth="1" opacity="0.55" />
      {/* andirons and logs */}
      <path d="M211 156 H257 M214 160 H254" stroke="var(--hearth-log)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="216" cy="156" r="2.4" fill="var(--hearth-log-end)" />
      <circle cx="252" cy="156" r="2.4" fill="var(--hearth-log-end)" />
      <circle cx="232" cy="159" r="3" fill="var(--hearth-ember)" opacity="0.8" />
      <circle cx="243" cy="160" r="2.2" fill="var(--hearth-ember)" opacity="0.7" />
      {/* fire */}
      <g className="hearth-flames">
        <path d="M232 156 C 216 146, 222 131, 232 120 C 237 133, 248 140, 242 153 C 240 158, 235 158, 232 156 Z" fill="var(--hearth-flame-a)" />
        <path d="M220 156 C 213 150, 215 142, 220 136 C 223 143, 228 148, 226 155 Z" fill="var(--hearth-flame-a)" opacity="0.85" />
        <path d="M244 156 C 240 150, 242 144, 246 139 C 249 145, 252 150, 250 156 Z" fill="var(--hearth-flame-a)" opacity="0.85" />
        <path d="M233 156 C 225 149, 228 140, 233 132 C 237 141, 243 146, 239 154 C 237 157, 235 157, 233 156 Z" fill="var(--hearth-flame-b)" />
        <path d="M234 156 C 230 151, 231 145, 234 140 C 236 146, 239 150, 237 155 Z" fill="var(--hearth-steam)" opacity="0.55" />
      </g>
      <g fill="var(--hearth-ember)" className="hearth-sparks">
        <circle cx="226" cy="126" r="1.4" /><circle cx="240" cy="118" r="1.2" /><circle cx="233" cy="110" r="1" />
      </g>
      {/* mantel and decor */}
      <rect x="170" y="69" width="130" height="11" rx="4" fill="var(--hearth-shelf)" stroke="var(--hearth-shelf-edge)" strokeWidth="1.6" />
      <path d="M176 72 H294" stroke="var(--hearth-frame)" strokeWidth="1.2" opacity="0.22" />
      <rect x="219" y="37" width="34" height="27" rx="3" fill="var(--hearth-frame)" stroke="var(--hearth-frame-edge)" strokeWidth="1.6" />
      <rect x="223" y="41" width="26" height="19" rx="1" fill="var(--hearth-sky-b)" />
      <circle cx="240" cy="47" r="3.6" fill="var(--hearth-sun)" />
      <path d="M223 55 C 228 50, 234 51, 239 55 C 243 51, 247 52, 249 55 V60 H223 Z" fill="var(--hearth-hill)" />
      {/* mantel candle */}
      <circle cx="189" cy="55" r="10" fill="var(--hearth-bulb)" opacity="0.17" />
      <rect x="184" y="59" width="10" height="10" rx="2" fill="var(--hearth-candle)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <path d="M189 59 V56.5" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />
      <path d="M189 50 C 185.8 54, 186.8 57, 189 58 C 191.2 57, 192.2 54, 189 50 Z" fill="var(--hearth-flame-a)" />
      {/* mantel plant */}
      <path d="M282 62 C 280 55, 278 51, 272 47 C 279 48, 283 53, 284 58 M284 62 C 285 54, 289 50, 294 48 C 290 53, 288 57, 288 62" fill="var(--hearth-plant)" />
      <path d="M284 64 V53" stroke="var(--hearth-plant-dark)" strokeWidth="1.2" />
      <rect x="277" y="62" width="15" height="7.5" rx="2" fill="var(--hearth-pot)" stroke="var(--hearth-shelf-edge)" strokeWidth="1" />

      {/* side table and mug */}
      <ellipse cx="42" cy="184" rx="18" ry="4" fill="var(--hearth-shadow)" opacity="0.25" />
      <rect x="38" y="157" width="6" height="27" fill="var(--hearth-wood)" />
      <path d="M32 182 H50" stroke="var(--hearth-wood)" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="41" cy="153" rx="23" ry="6" fill="var(--hearth-table)" stroke="var(--hearth-shelf-edge)" strokeWidth="1.2" />
      <path d="M50 145 C 57 145, 57 153, 51 153" fill="none" stroke="var(--hearth-mug-shade)" strokeWidth="2.2" />
      <rect x="35" y="138" width="16" height="15" rx="3.5" fill="var(--hearth-mug)" stroke="var(--hearth-mug-shade)" strokeWidth="1.3" />
      <path d="M40 134 C 38 131, 42 129, 40 125 M46 134 C 44 131, 48 129, 46 126" fill="none" stroke="var(--hearth-steam)" strokeWidth="1.3" strokeLinecap="round" opacity="0.75" />

      {/* armchair */}
      <ellipse cx="102" cy="183" rx="48" ry="6" fill="var(--hearth-shadow)" opacity="0.25" />
      <rect x="73" y="170" width="7" height="14" rx="2" fill="var(--hearth-wood)" />
      <rect x="128" y="170" width="7" height="14" rx="2" fill="var(--hearth-wood)" />
      <rect x="66" y="101" width="74" height="62" rx="20" fill="url(#hearth-chair-grad)" stroke="var(--hearth-chair-edge)" strokeWidth="2.2" />
      <path d="M78 108 C 92 103, 114 103, 128 108" fill="none" stroke="var(--hearth-frame)" strokeWidth="1.4" opacity="0.2" />
      <rect x="85" y="118" width="30" height="24" rx="8" fill="var(--hearth-pillow)" stroke="var(--hearth-chair-edge)" strokeWidth="1.4" transform="rotate(-7 100 130)" />
      <path d="M90 130 C 97 125, 104 133, 111 127" fill="none" stroke="var(--hearth-chair-edge)" strokeWidth="1.1" opacity="0.4" />
      <rect x="63" y="142" width="78" height="25" rx="12" fill="var(--hearth-chair-b)" stroke="var(--hearth-chair-edge)" strokeWidth="2.2" />
      <path d="M76 148 H126" stroke="var(--hearth-frame)" strokeWidth="1.2" opacity="0.15" />
      <rect x="55" y="131" width="20" height="37" rx="10" fill="var(--hearth-chair-a)" stroke="var(--hearth-chair-edge)" strokeWidth="2.2" />
      <rect x="132" y="131" width="20" height="37" rx="10" fill="var(--hearth-chair-a)" stroke="var(--hearth-chair-edge)" strokeWidth="2.2" />
      {/* throw blanket */}
      <path d="M55 138 C 64 135, 72 138, 74 144 L72 165 C 66 169, 58 167, 55 162 Z" fill="var(--hearth-throw)" />
      <path d="M58 148 C 63 147, 68 148, 71 150 M58 155 C 63 154, 68 155, 71 157" fill="none" stroke="var(--hearth-frame)" strokeWidth="1" opacity="0.25" />

      {/* sleeping cat on the rug */}
      <g className="hearth-cat">
        <path d="M166 184 C 158 183, 155 177, 160 172 C 166 166, 180 168, 184 176 C 187 181, 184 186, 178 186 C 174 186, 170 186, 166 184 Z" fill="var(--hearth-cat)" />
        <circle cx="186" cy="177" r="7.5" fill="var(--hearth-cat)" />
        <path d="M180 172 L178 166 L183 169 Z M189 170 L192 166 L193 172 Z" fill="var(--hearth-cat)" />
        <path d="M180 172 L179 168 M190 171 L191 168" stroke="var(--hearth-cat-dark)" strokeWidth="1" opacity="0.55" />
        <path d="M183 178 C 184 179, 186 179, 187 178 M188 179 C 189 180, 190 179, 191 178" fill="none" stroke="var(--hearth-cat-dark)" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M184 181 C 185 182.5, 187 182.5, 188 181" fill="none" stroke="var(--hearth-cat-dark)" strokeWidth="1" />
        <path d="M162 178 C 158 180, 158 184, 163 185" fill="none" stroke="var(--hearth-cat-dark)" strokeWidth="1.2" opacity="0.55" />
        <path d="M170 173 C 172 175, 174 176, 176 176 M173 171 C 175 173, 176 174, 178 175" fill="none" stroke="var(--hearth-cat-dark)" strokeWidth="1.1" opacity="0.5" />
      </g>

      {/* book stack by the hearth */}
      <rect x="287" y="173" width="28" height="6" rx="1.6" fill="var(--hearth-book-a)" />
      <rect x="291" y="168" width="23" height="5" rx="1.6" fill="var(--hearth-book-b)" />
      <rect x="289" y="164" width="21" height="4" rx="1.6" fill="var(--hearth-book-c)" />
    </svg>
  );
}
