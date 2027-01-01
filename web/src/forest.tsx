/**
 * Forest theme assets: a layered pine-forest clearing, a sidebar branch and
 * grove, ferns for page headers and a woodland empty-state illustration.
 * Shown only when <html data-skin="forest"> is active.
 */

/** Low treeline silhouette fixed along the bottom of the app. */
export function ForestAtmosphere() {
  return (
    <svg className="forest-atmosphere" viewBox="0 0 1440 170" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 170 V120 L26 88 L42 112 L68 62 L88 100 L112 78 L134 114 L162 70 L188 108 L214 54 L240 100 L268 74 L292 116 L322 66 L350 106 L378 82 L404 120 L436 64 L464 102 L492 78 L520 116 L552 56 L580 98 L610 74 L638 118 L670 68 L698 106 L728 82 L756 122 L788 60 L816 100 L846 76 L876 118 L908 64 L938 104 L968 80 L996 122 L1030 58 L1060 100 L1090 76 L1118 118 L1150 66 L1180 106 L1210 82 L1240 122 L1272 62 L1302 102 L1332 78 L1362 120 L1394 70 L1420 104 L1440 88 V170 Z" fill="var(--forest-silhouette)" />
      <g fill="var(--forest-silhouette-2)">
        <path d="M116 170 L132 126 L148 170 Z" /><path d="M330 170 L350 118 L370 170 Z" />
        <path d="M604 170 L622 122 L640 170 Z" /><path d="M880 170 L900 116 L920 170 Z" />
        <path d="M1148 170 L1166 122 L1184 170 Z" /><path d="M1366 170 L1384 128 L1402 170 Z" />
      </g>
    </svg>
  );
}

/** Branch with leaves and acorns hanging in the sidebar corner. */
export function ForestBranch() {
  return (
    <svg className="forest-branch" viewBox="0 0 90 96" aria-hidden="true" focusable="false">
      <path d="M18 2 C 30 24, 26 46, 44 64 C 52 72, 60 76, 70 78" fill="none" stroke="var(--forest-branch)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M30 26 C 42 32, 54 32, 64 24" fill="none" stroke="var(--forest-branch)" strokeWidth="2" strokeLinecap="round" />
      <g fill="var(--forest-leaf)">
        <ellipse cx="24" cy="18" rx="12" ry="5" transform="rotate(48 24 18)" />
        <ellipse cx="46" cy="38" rx="13" ry="5.4" transform="rotate(28 46 38)" />
        <ellipse cx="52" cy="58" rx="11" ry="4.6" transform="rotate(54 52 58)" />
        <ellipse cx="70" cy="68" rx="11" ry="4.8" transform="rotate(30 70 68)" />
        <ellipse cx="42" cy="76" rx="10" ry="4.2" transform="rotate(64 42 76)" />
      </g>
      <g fill="var(--forest-leaf-lite)">
        <ellipse cx="58" cy="24" rx="10" ry="4.2" transform="rotate(-12 58 24)" />
        <ellipse cx="34" cy="50" rx="9" ry="3.8" transform="rotate(-38 34 50)" />
        <ellipse cx="64" cy="50" rx="9" ry="3.8" transform="rotate(-24 64 50)" />
      </g>
      <g>
        <ellipse cx="62" cy="80" rx="5.8" ry="7" fill="var(--forest-acorn)" stroke="var(--forest-branch)" strokeWidth="1.3" />
        <path d="M55 77 C58 72, 66 72, 69 77 Z" fill="var(--forest-branch)" />
      </g>
    </svg>
  );
}

/** Grove strip above the sidebar footer. */
export function ForestGrove() {
  return (
    <svg className="forest-grove" viewBox="0 0 236 58" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <path d="M0 58 V48 C22 42, 44 46, 64 50 C92 40, 126 44, 156 50 C178 44, 206 44, 236 50 V58 Z" fill="var(--forest-grove-ground)" opacity="0.85" />
      <g fill="var(--forest-grove-far)" opacity="0.75">
        <path d="M28 52 L40 26 L52 52 Z" /><path d="M42 52 L52 32 L62 52 Z" />
        <path d="M168 52 L180 30 L192 52 Z" /><path d="M188 52 L198 34 L208 52 Z" />
      </g>
      <g fill="var(--forest-grove-near)">
        <rect x="13" y="48" width="4" height="10" rx="1" />
        <path d="M15 14 L29 38 H1 Z" /><path d="M15 28 L32 50 H-2 Z" />
        <rect x="78" y="46" width="4" height="12" rx="1" />
        <path d="M80 18 L94 40 H66 Z" /><path d="M80 32 L98 52 H62 Z" />
        <rect x="146" y="46" width="4" height="12" rx="1" />
        <path d="M148 20 L162 42 H134 Z" /><path d="M148 34 L165 52 H131 Z" />
        <rect x="214" y="48" width="4" height="10" rx="1" />
        <path d="M216 22 L229 42 H203 Z" /><path d="M216 34 L232 52 H200 Z" />
      </g>
      <g fill="none" stroke="var(--forest-grove-fern)" strokeWidth="2" strokeLinecap="round">
        <path d="M44 56 C 46 48, 54 44, 60 42" /><path d="M50 56 C 54 51, 61 49, 66 50" />
        <path d="M184 56 C 180 49, 174 46, 168 45" /><path d="M178 56 C 174 52, 168 51, 164 52" />
      </g>
      <g fill="var(--forest-grove-mushroom)">
        <ellipse cx="112" cy="53" rx="5" ry="2.8" /><rect x="110.6" y="53" width="2.8" height="5" rx="1" fill="var(--forest-grove-stem)" />
        <ellipse cx="124" cy="55" rx="3.4" ry="2" /><rect x="123" y="55" width="2" height="3.6" rx="1" fill="var(--forest-grove-stem)" />
      </g>
      <g fill="var(--forest-leaf-lite)">
        <ellipse cx="98" cy="55" rx="5" ry="2" transform="rotate(-18 98 55)" />
        <ellipse cx="138" cy="56" rx="4.4" ry="1.8" transform="rotate(14 138 56)" />
      </g>
    </svg>
  );
}

/** The dashboard hero: a cabin in a layered pine clearing. */
export function ForestScene() {
  return (
    <svg className="forest-scene" viewBox="0 0 340 200" aria-label="A cabin in a pine forest clearing with ferns and mushrooms" role="img">
      <defs>
        <linearGradient id="forest-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--forest-sky-a)" />
          <stop offset="100%" stopColor="var(--forest-sky-b)" />
        </linearGradient>
        <radialGradient id="forest-sun-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--forest-sun)" stopOpacity="0.8" />
          <stop offset="100%" stopColor="var(--forest-sun)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="forest-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--forest-ground-a)" />
          <stop offset="100%" stopColor="var(--forest-ground-b)" />
        </linearGradient>
        <linearGradient id="forest-tree" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--forest-tree-a)" />
          <stop offset="100%" stopColor="var(--forest-tree-b)" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="340" height="200" rx="24" fill="url(#forest-sky)" />
      <circle cx="282" cy="42" r="50" fill="url(#forest-sun-glow)" />
      <circle cx="282" cy="42" r="15" fill="var(--forest-sun)" opacity="0.85" />

      {/* birds high above the clearing */}
      <g fill="none" stroke="var(--forest-bird)" strokeWidth="1.6" strokeLinecap="round" opacity="0.7">
        <path d="M62 40 C66 36, 70 36, 73 40 C77 36, 81 36, 85 40" />
        <path d="M92 28 C95 25, 98 25, 100 28 C103 25, 106 25, 109 28" />
      </g>

      {/* far hills and mist */}
      <path d="M0 132 C 46 104, 96 112, 140 128 C 184 112, 244 108, 340 132 V200 H0 Z" fill="var(--forest-far)" opacity="0.55" />
      <ellipse cx="110" cy="132" rx="130" ry="13" fill="var(--forest-mist)" opacity="0.22" />
      <path d="M0 148 C 60 130, 112 140, 168 150 C 228 138, 286 138, 340 146 V200 H0 Z" fill="var(--forest-mid)" opacity="0.6" />

      {/* far tree line */}
      <g fill="var(--forest-far)" opacity="0.85">
        <path d="M44 144 L58 100 L72 144 Z" /><path d="M68 146 L80 110 L92 146 Z" />
        <path d="M246 145 L260 102 L274 145 Z" /><path d="M272 146 L285 112 L298 146 Z" />
        <path d="M18 146 L30 114 L42 146 Z" />
      </g>

      {/* clearing floor */}
      <path d="M0 160 C 54 148, 106 154, 160 164 C 214 150, 274 154, 340 162 V200 H0 Z" fill="url(#forest-ground)" />
      <path d="M140 196 C 162 182, 186 180, 214 168 C 232 162, 252 160, 268 156" fill="none" stroke="var(--forest-stream)" strokeWidth="7" strokeLinecap="round" opacity="0.65" />
      <path d="M150 197 C 170 186, 194 182, 220 172 C 238 166, 252 164, 264 160" fill="none" stroke="var(--forest-stream-light)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />

      {/* mid pines flanking the cabin */}
      <g>
        <rect x="97" y="132" width="8" height="40" rx="3" fill="var(--forest-trunk)" />
        <path d="M101 62 L126 108 H76 Z" fill="url(#forest-tree)" />
        <path d="M101 92 L132 136 H70 Z" fill="url(#forest-tree)" />
        <rect x="243" y="128" width="8" height="46" rx="3" fill="var(--forest-trunk)" />
        <path d="M247 56 L274 104 H220 Z" fill="url(#forest-tree)" />
        <path d="M247 88 L280 134 H214 Z" fill="url(#forest-tree)" />
      </g>

      {/* the cabin */}
      <g>
        <ellipse cx="196" cy="178" rx="54" ry="7" fill="var(--forest-shadow)" opacity="0.28" />
        <rect x="216" y="112" width="9" height="20" rx="1.5" fill="var(--forest-chimney)" />
        <path d="M220 110 C 214 102, 226 98, 220 88" fill="none" stroke="var(--forest-smoke)" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />
        <rect x="164" y="142" width="66" height="40" rx="2.5" fill="var(--forest-cabin)" stroke="var(--forest-cabin-edge)" strokeWidth="1.8" />
        <path d="M156 143 L197 112 L238 143 Z" fill="var(--forest-roof)" stroke="var(--forest-roof-edge)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M172 140 L197 121 L222 140" fill="none" stroke="var(--forest-roof-edge)" strokeWidth="1.2" opacity="0.55" />
        <rect x="175" y="151" width="16" height="16" rx="2" fill="var(--forest-window)" stroke="var(--forest-cabin-edge)" strokeWidth="1.5" />
        <path d="M183 151 V167 M175 159 H191" stroke="var(--forest-cabin-edge)" strokeWidth="1" opacity="0.75" />
        <rect x="211" y="155" width="12" height="27" rx="5" fill="var(--forest-door)" stroke="var(--forest-cabin-edge)" strokeWidth="1.3" />
        <circle cx="219" cy="169" r="1.1" fill="var(--forest-window)" />
        <rect x="197" y="155" width="8" height="10" rx="1.5" fill="var(--forest-window)" opacity="0.92" />
        <path d="M164 180 H230" stroke="var(--forest-cabin-edge)" strokeWidth="1.6" opacity="0.55" />
      </g>

      {/* big foreground pines left and right */}
      <g>
        <rect x="24" y="96" width="12" height="100" rx="4" fill="var(--forest-trunk)" />
        <path d="M30 18 L70 92 H-10 Z" fill="url(#forest-tree)" />
        <path d="M30 54 L82 126 H-22 Z" fill="url(#forest-tree)" />
        <path d="M30 90 L88 162 H-28 Z" fill="url(#forest-tree)" />
        <g fill="var(--forest-needles)" opacity="0.55">
          <path d="M18 72 C 10 80, 2 84, -8 86 C 0 78, 8 72, 18 72 Z" />
          <path d="M46 108 C 56 112, 64 118, 70 126 C 58 124, 48 118, 46 108 Z" />
          <path d="M12 136 C 4 142, -4 146, -14 148 C -6 140, 2 136, 12 136 Z" />
        </g>
      </g>
      <g>
        <rect x="316" y="92" width="11" height="100" rx="4" fill="var(--forest-trunk)" />
        <path d="M321 16 L360 88 H282 Z" fill="url(#forest-tree)" />
        <path d="M321 52 L368 122 H274 Z" fill="url(#forest-tree)" />
        <path d="M321 88 L374 158 H268 Z" fill="url(#forest-tree)" />
        <g fill="var(--forest-needles)" opacity="0.5">
          <path d="M336 70 C 344 76, 350 82, 354 90 C 344 86, 338 78, 336 70 Z" />
          <path d="M302 112 C 294 118, 286 122, 278 124 C 288 116, 296 112, 302 112 Z" />
        </g>
      </g>

      {/* foreground ferns, rocks and mushrooms */}
      <g fill="none" stroke="var(--forest-fern)" strokeWidth="3" strokeLinecap="round">
        <path d="M56 190 C 56 178, 44 170, 30 168" /><path d="M60 190 C 64 178, 74 170, 88 166" />
        <path d="M112 194 C 108 184, 98 178, 86 176" /><path d="M116 194 C 122 184, 132 180, 144 178" />
        <path d="M262 192 C 258 182, 248 176, 236 174" /><path d="M266 192 C 272 182, 282 178, 294 176" />
      </g>
      <g fill="var(--forest-fern)" opacity="0.8">
        <ellipse cx="44" cy="168" rx="5" ry="2" transform="rotate(-42 44 168)" />
        <ellipse cx="76" cy="168" rx="5" ry="2" transform="rotate(38 76 168)" />
        <ellipse cx="104" cy="181" rx="4.6" ry="1.8" transform="rotate(-36 104 181)" />
        <ellipse cx="126" cy="182" rx="4.6" ry="1.8" transform="rotate(34 126 182)" />
      </g>
      <g>
        <ellipse cx="146" cy="184" rx="9" ry="5" fill="var(--forest-rock)" />
        <ellipse cx="290" cy="186" rx="11" ry="5.5" fill="var(--forest-rock)" opacity="0.9" />
        <g transform="translate(132 174)">
          <rect x="7" y="8" width="4.5" height="9" rx="2" fill="var(--forest-mushroom-stem)" />
          <path d="M0 9 C 1 1, 17 1, 18 9 C 12 11, 6 11, 0 9 Z" fill="var(--forest-mushroom)" />
          <circle cx="6" cy="6" r="1.2" fill="var(--forest-mushroom-stem)" /><circle cx="12" cy="7" r="1" fill="var(--forest-mushroom-stem)" />
        </g>
        <g transform="translate(288 178) scale(0.72)">
          <rect x="7" y="8" width="4.5" height="9" rx="2" fill="var(--forest-mushroom-stem)" />
          <path d="M0 9 C 1 1, 17 1, 18 9 C 12 11, 6 11, 0 9 Z" fill="var(--forest-mushroom)" />
          <circle cx="6" cy="6" r="1.2" fill="var(--forest-mushroom-stem)" />
        </g>
      </g>
      <g fill="var(--forest-firefly)">
        <circle cx="92" cy="150" r="2" /><circle cx="142" cy="146" r="1.7" />
        <circle cx="232" cy="142" r="1.9" /><circle cx="258" cy="124" r="1.6" /><circle cx="68" cy="120" r="1.7" />
      </g>
    </svg>
  );
}

/** Hand-drawn leafy divider for the forest dashboard greeting. */
export function ForestDivider() {
  return (
    <svg className="forest-divider" viewBox="0 0 240 18" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <path d="M4 10 C 40 4, 72 14, 108 9 S 170 4, 204 10 S 228 12, 236 7" fill="none" stroke="var(--forest-divider)" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <g fill="var(--forest-divider-leaf)">
        <ellipse cx="70" cy="9" rx="7" ry="2.8" transform="rotate(-22 70 9)" />
        <ellipse cx="126" cy="9" rx="7" ry="2.8" transform="rotate(22 126 9)" />
        <ellipse cx="176" cy="8" rx="6" ry="2.4" transform="rotate(-20 176 8)" />
      </g>
    </svg>
  );
}

/** Fern cluster for the top-right of page headers. */
export function ForestFern() {
  return (
    <svg className="forest-head-art" viewBox="0 0 160 84" aria-hidden="true" focusable="false">
      <g fill="none" stroke="var(--forest-fern)" strokeWidth="2.2" strokeLinecap="round">
        <path d="M152 78 C 128 70, 108 52, 98 24" />
        <path d="M150 78 C 120 78, 92 70, 70 54" />
        <path d="M154 74 C 138 56, 132 38, 132 18" />
      </g>
      <g fill="var(--forest-fern)">
        <ellipse cx="116" cy="36" rx="12" ry="4.2" transform="rotate(-70 116 36)" />
        <ellipse cx="106" cy="46" rx="11" ry="4" transform="rotate(-50 106 46)" />
        <ellipse cx="100" cy="58" rx="11" ry="4" transform="rotate(-35 100 58)" />
        <ellipse cx="94" cy="66" rx="10" ry="3.8" transform="rotate(-18 94 66)" />
        <ellipse cx="122" cy="62" rx="12" ry="4.2" transform="rotate(-58 122 62)" />
        <ellipse cx="102" cy="74" rx="12" ry="4.2" transform="rotate(-30 102 74)" />
        <ellipse cx="82" cy="62" rx="11" ry="4" transform="rotate(-38 82 62)" />
        <ellipse cx="78" cy="72" rx="10" ry="3.6" transform="rotate(-16 78 72)" />
        <ellipse cx="140" cy="34" rx="10" ry="3.8" transform="rotate(-82 140 34)" />
        <ellipse cx="138" cy="48" rx="10" ry="3.8" transform="rotate(-64 138 48)" />
      </g>
      <g fill="var(--forest-leaf-lite)">
        <ellipse cx="130" cy="72" rx="7" ry="2.6" transform="rotate(20 130 72)" />
        <ellipse cx="64" cy="48" rx="8" ry="3" transform="rotate(-46 64 48)" />
        <ellipse cx="88" cy="38" rx="8" ry="3" transform="rotate(-66 88 38)" />
      </g>
      <g>
        <circle cx="150" cy="66" r="3" fill="var(--forest-berry)" />
        <circle cx="156" cy="62" r="2.6" fill="var(--forest-berry)" />
        <circle cx="145" cy="60" r="2.4" fill="var(--forest-berry)" />
      </g>
    </svg>
  );
}

/** Empty-state illustration: a sapling, fern and mushroom. */
export function ForestEmptyArt() {
  return (
    <svg className="forest-empty-art" viewBox="0 0 100 68" aria-hidden="true" focusable="false">
      <ellipse cx="50" cy="61" rx="32" ry="5" fill="var(--forest-grove-ground)" opacity="0.8" />
      <rect x="49" y="34" width="4" height="26" rx="2" fill="var(--forest-trunk)" />
      <path d="M51 6 L64 32 H38 Z" fill="var(--forest-tree-a)" />
      <path d="M51 20 L68 46 H34 Z" fill="var(--forest-tree-b)" />
      <g fill="none" stroke="var(--forest-fern)" strokeWidth="2" strokeLinecap="round">
        <path d="M24 60 C 22 52, 16 48, 10 46" /><path d="M24 60 C 28 52, 34 48, 40 48" />
        <path d="M76 60 C 78 53, 84 49, 90 48" />
      </g>
      <g>
        <rect x="71" y="53" width="4" height="8" rx="2" fill="var(--forest-mushroom-stem)" />
        <path d="M64 54 C 65 46, 81 46, 82 54 C 76 56, 70 56, 64 54 Z" fill="var(--forest-mushroom)" />
        <circle cx="70" cy="51" r="1.2" fill="var(--forest-mushroom-stem)" /><circle cx="76" cy="52" r="1" fill="var(--forest-mushroom-stem)" />
      </g>
    </svg>
  );
}
