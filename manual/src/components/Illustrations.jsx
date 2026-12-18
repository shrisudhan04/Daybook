/**
 * Drawings for the manual, in Onedesk's own colours (they follow light and dark mode through CSS classes in
 * app.css, "Illustrations"). They are decoration only: hidden from screen readers, and every one is a picture of
 * an idea (a checklist, a calendar), never of a screen the app doesn't have.
 */

const Svg = ({ box = '0 0 240 150', className = '', children }) => (
  <svg className={`ill ${className}`} viewBox={box} aria-hidden="true" focusable="false">
    {children}
  </svg>
);

const Blob = () => (
  <>
    <ellipse className="i-blob" cx="120" cy="80" rx="104" ry="62" />
    <circle className="i-dot i-twinkle" cx="28" cy="34" r="3" />
    <circle className="i-dot i-twinkle i-delay-2" cx="214" cy="118" r="4" />
    <circle className="i-dot i-twinkle i-delay-3" cx="206" cy="26" r="2.5" />
  </>
);

const Tick = ({ d, len = 16, delay = 0 }) => (
  <path className="i-tick i-draw" d={d} style={{ '--len': len, animationDelay: `${0.4 + delay}s` }} />
);

/** A gear outline: `teeth` square teeth between radius r1 and r2 around (cx, cy). */
function gear(cx, cy, r1, r2, teeth) {
  const pts = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [r, f] of [[r1, -0.32], [r2, -0.2], [r2, 0.2], [r1, 0.32]]) {
      const t = a + f * step;
      pts.push(`${(cx + r * Math.cos(t)).toFixed(1)},${(cy + r * Math.sin(t)).toFixed(1)}`);
    }
  }
  return `M${pts.join('L')}Z`;
}

const SCENES = {
  dashboard: () => (
    <>
      <rect className="i-card" x="44" y="26" width="152" height="100" rx="12" />
      <rect className="i-soft" x="56" y="38" width="60" height="7" rx="3.5" />
      <circle className="i-track" cx="86" cy="88" r="22" />
      <circle className="i-ring-arc i-draw" cx="86" cy="88" r="22" style={{ '--len': 138 }} strokeDasharray="100 138" transform="rotate(-90 86 88)" />
      <text className="i-num" x="86" y="93" textAnchor="middle">72%</text>
      {[[126, 34], [142, 22], [158, 44], [174, 30]].map(([x, h], i) => (
        <rect key={x} className={i === 2 ? 'i-accent i-grow' : 'i-bar i-grow'} x={x} y={110 - h} width="11" height={h} rx="3" style={{ animationDelay: `${0.3 + i * 0.1}s` }} />
      ))}
      <g className="i-float i-delay-2">
        <circle className="i-sun" cx="196" cy="30" r="11" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <rect key={a} className="i-sun" x="195" y="12" width="2" height="5" rx="1" transform={`rotate(${a} 196 30)`} />
        ))}
      </g>
    </>
  ),
  tasks: () => (
    <>
      <rect className="i-card" x="52" y="20" width="136" height="112" rx="12" />
      {[42, 72, 102].map((y, i) => (
        <g key={y}>
          <circle className={i < 2 ? 'i-check' : 'i-box'} cx="74" cy={y} r="9" />
          {i < 2 && <Tick d={`M69.5 ${y}l3.2 3.4 6-6.6`} delay={i * 0.35} />}
          <rect className={i < 2 ? 'i-soft' : 'i-line-fill'} x="92" y={y - 4} width={[62, 48, 70][i]} height="8" rx="4" />
          {i === 2 && <rect className="i-warm" x="168" y={y - 6} width="5" height="12" rx="2.5" />}
        </g>
      ))}
      <g className="i-float">
        <circle className="i-accent" cx="196" cy="118" r="15" />
        <path className="i-white-stroke" d="M190 118h12M196 112v12" />
      </g>
    </>
  ),
  notes: () => (
    <>
      <g transform="rotate(-5 120 76)">
        <rect className="i-card" x="70" y="20" width="102" height="114" rx="10" />
        {[84, 100, 116, 132, 148].map((x) => (
          <circle key={x} className="i-soft" cx={x + 6} cy="20" r="4" />
        ))}
        <rect className="i-line-fill" x="84" y="40" width="58" height="7" rx="3.5" />
        {[60, 78, 96].map((y, i) => (
          <g key={y}>
            <rect className={i === 0 ? 'i-check-sq' : 'i-box-sq'} x="84" y={y - 6} width="11" height="11" rx="3" />
            {i === 0 && <Tick d={`M86.5 ${y - 0.5}l2.4 2.6 4.3-4.8`} len={12} />}
            <rect className="i-soft" x="101" y={y - 3.5} width={[52, 40, 46][i]} height="7" rx="3.5" />
          </g>
        ))}
        <rect className="i-soft" x="84" y="110" width="66" height="7" rx="3.5" />
      </g>
      <g className="i-float i-delay-2" transform="rotate(38 188 70)">
        <rect className="i-warm" x="182" y="34" width="13" height="62" rx="3" />
        <rect className="i-pink" x="182" y="30" width="13" height="10" rx="3" />
        <path className="i-ink" d="M182 96l6.5 14 6.5-14z" />
      </g>
    </>
  ),
  meetings: () => (
    <>
      {[[72, 'i-accent'], [168, 'i-warm']].map(([x, c]) => (
        <g key={x}>
          <circle className={c} cx={x} cy="66" r="13" />
          <path className={c} d={`M${x - 22} 112a22 22 0 0 1 44 0z`} />
        </g>
      ))}
      <g className="i-float">
        <rect className="i-card" x="96" y="20" width="48" height="34" rx="10" />
        <path className="i-card" d="M110 53l-6 10 14-10" />
        <text className="i-q" x="120" y="45" textAnchor="middle">?</text>
      </g>
      <rect className="i-card" x="88" y="84" width="64" height="44" rx="9" />
      {[96, 108, 120].map((y, i) => (
        <g key={y}>
          <circle className={i === 0 ? 'i-check' : 'i-box'} cx="99" cy={y} r="4.5" />
          <rect className="i-soft" x="108" y={y - 3} width={[34, 28, 32][i]} height="6" rx="3" />
        </g>
      ))}
    </>
  ),
  modules: () => (
    <>
      <rect className="i-card" x="38" y="24" width="164" height="104" rx="12" />
      <rect className="i-head" x="38" y="24" width="164" height="22" rx="12" />
      <rect className="i-head" x="38" y="36" width="164" height="10" />
      {[46, 66, 86, 106].map((y) => (
        <line key={y} className="i-grid" x1="38" x2="202" y1={y} y2={y} />
      ))}
      {[80, 124, 164].map((x) => (
        <line key={x} className="i-grid" x1={x} x2={x} y1="24" y2="128" />
      ))}
      {[56, 76, 96, 116].map((y, i) => (
        <g key={y}>
          <rect className="i-soft" x="46" y={y - 3.5} width="26" height="7" rx="3.5" />
          <rect className={['i-green', 'i-warm', 'i-accent', 'i-green'][i]} x="88" y={y - 5} width="28" height="10" rx="5" />
          <rect className="i-soft" x="132" y={y - 3.5} width="22" height="7" rx="3.5" />
          <rect className="i-soft" x="172" y={y - 3.5} width="20" height="7" rx="3.5" />
        </g>
      ))}
      <rect className="i-select" x="124" y="66" width="40" height="20" />
      <rect className="i-accent i-pulse-sq" x="160" y="82" width="7" height="7" rx="1.5" />
    </>
  ),
  documents: () => (
    <>
      <path className="i-folder-back" d="M50 50h34l8 9h66a8 8 0 0 1 8 8v52a8 8 0 0 1-8 8H50a8 8 0 0 1-8-8V58a8 8 0 0 1 8-8z" />
      <g className="i-float">
        <rect className="i-card" x="70" y="30" width="64" height="76" rx="7" />
        <rect className="i-pdf" x="78" y="40" width="22" height="11" rx="3" />
        {[60, 70, 80, 90].map((y, i) => (
          <rect key={y} className="i-soft" x="78" y={y} width={[46, 38, 44, 30][i]} height="5" rx="2.5" />
        ))}
      </g>
      <path className="i-folder" d="M42 74h124a8 8 0 0 1 8 8l-6 38a8 8 0 0 1-8 7H48a8 8 0 0 1-8-7l-6-38a8 8 0 0 1 8-8z" />
      <g className="i-float i-delay-2">
        <path className="i-folder-2" d="M168 36h16l4 5h20a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5h-40a5 5 0 0 1-5-5V41a5 5 0 0 1 5-5z" />
      </g>
    </>
  ),
  passwords: () => (
    <>
      <path className="i-shield" d="M120 18l44 15v34c0 30-19 50-44 60-25-10-44-30-44-60V33z" />
      <circle className="i-white" cx="120" cy="66" r="10" />
      <rect className="i-white" x="116" y="70" width="8" height="20" rx="3" />
      <g className="i-float i-delay-2" transform="rotate(-30 190 100)">
        <circle className="i-warm-ring" cx="178" cy="100" r="11" />
        <rect className="i-warm" x="188" y="97" width="32" height="6" rx="3" />
        <rect className="i-warm" x="208" y="103" width="5" height="8" rx="2" />
        <rect className="i-warm" x="200" y="103" width="5" height="6" rx="2" />
      </g>
      <g className="i-float">
        <rect className="i-card" x="26" y="96" width="62" height="26" rx="8" />
        {[38, 50, 62, 74].map((x, i) => (
          <circle key={x} className="i-ink-dot i-blink" cx={x} cy="109" r="3.5" style={{ animationDelay: `${i * 0.2}s` }} />
        ))}
      </g>
    </>
  ),
  calendar: () => (
    <>
      <rect className="i-card" x="56" y="24" width="128" height="106" rx="12" />
      <path className="i-accent" d="M68 24h104a12 12 0 0 1 12 12v8H56v-8a12 12 0 0 1 12-12z" />
      {[84, 156].map((x) => (
        <rect key={x} className="i-ink" x={x - 3} y="16" width="6" height="16" rx="3" />
      ))}
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3, 4, 5, 6].map((c) => {
          const x = 72 + c * 16;
          const y = 60 + r * 18;
          if (r === 2 && c === 4) return null;
          return <circle key={`${r}${c}`} className={r === 1 && c === 1 ? 'i-warm' : 'i-soft'} cx={x} cy={y} r="4" />;
        }),
      )}
      <circle className="i-accent i-pulse" cx="136" cy="96" r="9" />
      <text className="i-day" x="136" y="100" textAnchor="middle">18</text>
    </>
  ),
  reminders: () => (
    <>
      <g className="i-ring">
        <circle className="i-bell-ear" cx="94" cy="44" r="12" />
        <circle className="i-bell-ear" cx="146" cy="44" r="12" />
        <rect className="i-ink" x="92" y="112" width="6" height="14" rx="3" transform="rotate(30 95 119)" />
        <rect className="i-ink" x="142" y="112" width="6" height="14" rx="3" transform="rotate(-30 145 119)" />
        <circle className="i-card i-card--thick" cx="120" cy="82" r="38" />
        <path className="i-hand" d="M120 82V60M120 82l14 9" />
        <circle className="i-accent" cx="120" cy="82" r="4" />
      </g>
      {[0, 1].map((i) => (
        <g key={i}>
          <path className="i-wave i-pulse" d={`M${62 - i * 12} ${60 - i * 6}a40 40 0 0 0 0 44`} style={{ animationDelay: `${i * 0.4}s` }} />
          <path className="i-wave i-pulse" d={`M${178 + i * 12} ${60 - i * 6}a40 40 0 0 1 0 44`} style={{ animationDelay: `${i * 0.4}s` }} />
        </g>
      ))}
    </>
  ),
  tickets: () => (
    <>
      <g transform="rotate(-6 120 76)">
        <path className="i-ticket" d="M44 42h152v24a10 10 0 0 0 0 20v24H44V86a10 10 0 0 0 0-20z" />
        <line className="i-dash" x1="154" x2="154" y1="46" y2="106" />
        <circle className="i-accent" cx="66" cy="64" r="5" />
        <circle className="i-warm" cx="134" cy="64" r="5" />
        <path className="i-route i-draw" d="M72 64c18-14 38-14 56 0" style={{ '--len': 64 }} />
        <rect className="i-soft" x="58" y="84" width="34" height="7" rx="3.5" />
        <rect className="i-soft" x="104" y="84" width="34" height="7" rx="3.5" />
        {[164, 169, 172, 177, 181, 184, 189].map((x, i) => (
          <rect key={x} className="i-ink" x={x} y="56" width={i % 3 ? 2 : 3} height="40" rx="1" />
        ))}
      </g>
      <g className="i-float">
        <path className="i-accent" d="M196 22l-26 10 10 3 3 10z" />
      </g>
    </>
  ),
  settings: () => (
    <>
      <g className="i-spin">
        <path className="i-accent" d={gear(92, 72, 28, 36, 9)} />
        <circle className="i-blob-hole" cx="92" cy="72" r="11" />
      </g>
      <g className="i-spin i-spin--back">
        <path className="i-warm" d={gear(132, 108, 15, 20, 7)} />
        <circle className="i-blob-hole" cx="132" cy="108" r="6" />
      </g>
      <rect className="i-card" x="146" y="34" width="66" height="62" rx="10" />
      {[52, 78].map((y, i) => (
        <g key={y}>
          <rect className="i-soft" x="156" y={y - 3} width="20" height="6" rx="3" />
          <rect className={i === 0 ? 'i-accent' : 'i-switch-off'} x="182" y={y - 7} width="22" height="14" rx="7" />
          <circle className="i-white" cx={i === 0 ? 197 : 189} cy={y} r="5" />
        </g>
      ))}
    </>
  ),
  apps: () => (
    <>
      <rect className="i-card" x="38" y="30" width="124" height="80" rx="8" />
      <rect className="i-screen" x="46" y="38" width="108" height="64" rx="4" />
      <rect className="i-accent" x="46" y="38" width="26" height="64" rx="4" />
      {[50, 62, 74].map((y) => (
        <rect key={y} className="i-soft" x="80" y={y} width="62" height="6" rx="3" />
      ))}
      <path className="i-card" d="M28 112h144l-8 10H36z" />
      <g className="i-float">
        <rect className="i-card i-card--thick" x="168" y="50" width="44" height="80" rx="9" />
        <rect className="i-screen" x="174" y="60" width="32" height="56" rx="3" />
        {[68, 78, 88].map((y) => (
          <rect key={y} className="i-soft" x="178" y={y} width="24" height="5" rx="2.5" />
        ))}
        <circle className="i-accent" cx="190" cy="106" r="5" />
      </g>
      <g className="i-spin">
        <circle className="i-white" cx="164" cy="30" r="12" />
        <path className="i-sync" d="M157 27a8 8 0 0 1 14-2M171 33a8 8 0 0 1-14 2" />
      </g>
    </>
  ),
};

/** The picture for one part of Onedesk, by module id. */
export function ModuleArt({ id, className = '' }) {
  const Scene = SCENES[id];
  if (!Scene) return null;
  return (
    <Svg className={`ill--module ${className}`}>
      <Blob />
      <Scene />
    </Svg>
  );
}

/** "Nothing here": a page and a magnifying glass. */
export function SearchArt({ lost = false }) {
  return (
    <Svg className="ill--empty">
      <Blob />
      <g transform="rotate(-6 104 76)">
        <rect className="i-card" x="66" y="24" width="80" height="100" rx="10" />
        {[46, 60, 74, 88].map((y, i) => (
          <rect key={y} className="i-soft" x="78" y={y} width={[52, 40, 46, 30][i]} height="7" rx="3.5" />
        ))}
      </g>
      {lost && <text className="i-q i-q--big i-float i-delay-2" x="196" y="58" textAnchor="middle">?</text>}
      <g className="i-search">
        <circle className="i-lens" cx="150" cy="88" r="24" />
        <rect className="i-ink" x="164" y="104" width="10" height="34" rx="5" transform="rotate(-45 169 121)" />
      </g>
    </Svg>
  );
}

/** The home page picture: a planner window with a ticked list, and a note, a reminder and a day floating around it. */
export function HeroArt() {
  return (
    <Svg box="0 0 520 400" className="ill--hero">
      <ellipse className="i-blob" cx="270" cy="210" rx="240" ry="170" />
      <circle className="i-dot i-twinkle" cx="40" cy="70" r="5" />
      <circle className="i-dot i-twinkle i-delay-2" cx="490" cy="330" r="6" />
      <circle className="i-dot i-twinkle i-delay-3" cx="470" cy="40" r="4" />

      <g className="i-rise">
        <rect className="i-card i-shadow" x="60" y="60" width="380" height="270" rx="18" />
        <path className="i-soft" d="M78 60h344a18 18 0 0 1 18 18v12H60V78a18 18 0 0 1 18-18z" />
        {[82, 98, 114].map((x, i) => (
          <circle key={x} className={['i-pink', 'i-warm', 'i-green'][i]} cx={x} cy="75" r="5" />
        ))}
        <rect className="i-side" x="60" y="90" width="96" height="240" />
        <rect className="i-accent" x="72" y="104" width="72" height="18" rx="6" />
        {[136, 158, 180, 202, 224].map((y, i) => (
          <g key={y}>
            <rect className={i === 1 ? 'i-accent-soft' : 'i-transparent'} x="68" y={y - 8} width="80" height="18" rx="6" />
            <rect className="i-soft-2" x="76" y={y - 2} width="9" height="9" rx="2.5" />
            <rect className="i-soft-2" x="92" y={y - 1} width={[40, 34, 44, 30, 38][i]} height="7" rx="3.5" />
          </g>
        ))}
        <rect className="i-ink-soft" x="176" y="108" width="120" height="14" rx="7" />
        <rect className="i-soft" x="176" y="130" width="180" height="8" rx="4" />
        <rect className="i-track-bar" x="176" y="150" width="240" height="8" rx="4" />
        <rect className="i-accent i-grow-x" x="176" y="150" width="156" height="8" rx="4" />
        {[184, 222, 260, 298].map((y, i) => (
          <g key={y}>
            <rect className="i-row" x="176" y={y - 16} width="240" height="32" rx="9" />
            <circle className={i < 2 ? 'i-check' : 'i-box'} cx="196" cy={y} r="9" />
            {i < 2 && <Tick d={`M191.5 ${y}l3.2 3.4 6-6.6`} delay={0.5 + i * 0.4} />}
            <rect className={i < 2 ? 'i-soft' : 'i-line-fill'} x="214" y={y - 4} width={[110, 86, 124, 96][i]} height="8" rx="4" />
            <rect className={['i-green', 'i-accent', 'i-warm', 'i-pink'][i]} x={i % 2 ? 352 : 362} y={y - 6} width={i % 2 ? 50 : 40} height="12" rx="6" />
          </g>
        ))}
      </g>

      <g className="i-float">
        <g transform="rotate(6 430 92)">
          <rect className="i-note i-shadow" x="380" y="34" width="104" height="96" rx="12" />
          <rect className="i-note-line" x="394" y="52" width="58" height="8" rx="4" />
          {[74, 90, 106].map((y, i) => (
            <g key={y}>
              <rect className={i === 0 ? 'i-check-sq' : 'i-note-box'} x="394" y={y - 5} width="10" height="10" rx="2.5" />
              <rect className="i-note-line" x="410" y={y - 3} width={[54, 44, 50][i]} height="6" rx="3" />
            </g>
          ))}
        </g>
      </g>

      <g className="i-float i-delay-2">
        <rect className="i-card i-shadow" x="14" y="262" width="150" height="58" rx="14" />
        <circle className="i-accent-soft" cx="44" cy="291" r="17" />
        <g className="i-ring">
          <path className="i-accent" d="M44 280a8 8 0 0 1 8 8v6l3 4H33l3-4v-6a8 8 0 0 1 8-8z" />
          <circle className="i-accent" cx="44" cy="301" r="2.5" />
        </g>
        <rect className="i-ink-soft" x="70" y="280" width="70" height="8" rx="4" />
        <rect className="i-soft" x="70" y="296" width="50" height="7" rx="3.5" />
      </g>

      <g className="i-float i-delay-3">
        <rect className="i-card i-shadow" x="392" y="262" width="84" height="82" rx="14" />
        <path className="i-accent" d="M406 262h56a14 14 0 0 1 14 14v6h-84v-6a14 14 0 0 1 14-14z" />
        <text className="i-day-big" x="434" y="326" textAnchor="middle">18</text>
      </g>

      <g className="i-twinkle i-delay-3">
        <path className="i-sparkle" d="M30 190l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" />
      </g>
      <g className="i-twinkle">
        <path className="i-sparkle" d="M478 196l3.5 8.5 8.5 3.5-8.5 3.5-3.5 8.5-3.5-8.5-8.5-3.5 8.5-3.5z" />
      </g>
    </Svg>
  );
}

/** The Welcome card: an open manual with steps and a screenshot, a play button and a search glass around it. */
export function WelcomeArt() {
  return (
    <Svg box="0 0 320 150" className="ill--welcome">
      <ellipse className="i-blob" cx="160" cy="82" rx="140" ry="62" />
      <circle className="i-dot i-twinkle" cx="26" cy="40" r="3.5" />
      <circle className="i-dot i-twinkle i-delay-2" cx="300" cy="118" r="4" />
      <g className="i-rise">
        <path className="i-card" d="M160 34c-22-10-50-12-74-8v96c24-4 52-2 74 8z" />
        <path className="i-card" d="M160 34c22-10 50-12 74-8v96c-24-4-52-2-74 8z" />
        {[48, 62, 76].map((y, i) => (
          <g key={y}>
            <circle className="i-accent" cx="100" cy={y + 3} r="4" />
            <rect className="i-soft" x="110" y={y} width={[38, 32, 40][i]} height="6" rx="3" />
          </g>
        ))}
        <rect className="i-soft" x="98" y="94" width="48" height="6" rx="3" />
        <rect className="i-screen" x="172" y="44" width="50" height="34" rx="4" />
        <rect className="i-accent" x="172" y="44" width="12" height="34" rx="4" />
        <rect className="i-soft-2" x="188" y="52" width="26" height="4" rx="2" />
        <rect className="i-soft-2" x="188" y="61" width="20" height="4" rx="2" />
        <rect className="i-soft" x="172" y="88" width="48" height="6" rx="3" />
        <rect className="i-soft" x="172" y="100" width="36" height="6" rx="3" />
      </g>
      <g className="i-float">
        <circle className="i-accent i-shadow" cx="262" cy="42" r="17" />
        <path className="i-white" d="M257 34l13 8-13 8z" />
      </g>
      <g className="i-float i-delay-2">
        <circle className="i-lens" cx="58" cy="98" r="13" />
        <rect className="i-ink" x="65" y="106" width="6" height="18" rx="3" transform="rotate(-45 68 115)" />
      </g>
    </Svg>
  );
}
