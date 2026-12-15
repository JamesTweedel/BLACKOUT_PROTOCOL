import type { ScenarioId } from './mission-types';

const CITY_BLOCKS: Array<[number, number, number, number]> = [
  [44, 92, 100, 54], [156, 92, 66, 54], [236, 92, 100, 54],
  [40, 160, 76, 68], [128, 160, 96, 68], [238, 160, 90, 68],
  [48, 242, 104, 62], [166, 242, 72, 62], [252, 242, 86, 62],
  [40, 318, 86, 50], [140, 318, 92, 50], [246, 318, 74, 50],
];

const CITY_BUILDINGS: Array<[number, number, number, number]> = [
  [54, 101, 26, 16], [86, 100, 18, 22], [110, 104, 26, 14],
  [164, 100, 22, 16], [192, 100, 22, 24], [320, 104, 10, 24],
  [48, 168, 24, 20], [78, 170, 30, 16], [52, 198, 24, 20],
  [136, 168, 34, 18], [176, 168, 38, 26], [140, 196, 26, 24], [174, 202, 40, 16],
  [246, 168, 30, 22], [284, 170, 34, 18], [252, 200, 58, 18],
  [56, 250, 28, 18], [90, 250, 24, 28], [120, 254, 24, 16], [58, 278, 50, 16],
  [174, 250, 24, 20], [204, 250, 26, 18], [178, 280, 44, 14],
  [260, 250, 34, 18], [300, 250, 30, 24], [262, 278, 52, 16],
  [48, 326, 26, 16], [82, 326, 36, 20], [52, 348, 40, 12],
  [148, 326, 30, 18], [186, 326, 38, 16], [152, 350, 52, 12],
  [254, 326, 28, 18], [290, 326, 22, 24],
];

const CITY_WINDOWS: Array<[number, number, string]> = [
  [90, 105, '#4fe6f5'], [96, 105, '#143340'], [90, 112, '#143340'], [96, 112, '#4fe6f5'],
  [142, 173, '#4fe6f5'], [148, 173, '#4fe6f5'], [154, 173, '#143340'], [160, 173, '#4fe6f5'],
  [142, 179, '#143340'], [148, 179, '#f6c15a'], [154, 179, '#4fe6f5'], [160, 179, '#143340'],
  [209, 255, '#4fe6f5'], [215, 255, '#143340'], [221, 255, '#4fe6f5'],
  [209, 261, '#143340'], [215, 261, '#f6c15a'], [221, 261, '#4fe6f5'],
  [266, 255, '#143340'], [272, 255, '#4fe6f5'], [278, 255, '#4fe6f5'], [284, 255, '#143340'],
  [62, 284, '#4fe6f5'], [68, 284, '#4fe6f5'], [74, 284, '#143340'], [80, 284, '#4fe6f5'],
];

function GridNode({ x, y, delay = 0 }: { x: number; y: number; delay?: number }) {
  const color = '#00d6ef';
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="24" fill="url(#bp-live-glow)" opacity=".5" />
      <circle className="city-ping" r="11" fill="none" stroke={color} strokeWidth="1.2" style={{ animationDelay: `${delay}s` }} />
      <rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="#0c1a22" stroke={color} strokeWidth="1.6" />
      <circle r="1.8" fill={color} />
    </g>
  );
}

export function GridSchematic() {
  return (
    <svg className="city-schematic" viewBox="0 0 600 440" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="bp-grid-minor" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="rgba(96,150,170,.15)" strokeWidth=".7" />
        </pattern>
        <pattern id="bp-grid-major" width="120" height="120" patternUnits="userSpaceOnUse">
          <path d="M120 0H0V120" fill="none" stroke="rgba(96,150,170,.22)" strokeWidth="1" />
        </pattern>
        <pattern id="bp-fault-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="9" stroke="rgba(226,81,91,.3)" strokeWidth="2" />
        </pattern>
        <linearGradient id="bp-water" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="rgba(8,52,68,.72)" />
          <stop offset="1" stopColor="rgba(4,20,30,.94)" />
        </linearGradient>
        <radialGradient id="bp-live-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="rgba(0,207,232,.5)" />
          <stop offset="1" stopColor="rgba(0,207,232,0)" />
        </radialGradient>
        <radialGradient id="bp-fault-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="rgba(226,81,91,.4)" />
          <stop offset="1" stopColor="rgba(226,81,91,0)" />
        </radialGradient>
      </defs>

      <rect width="600" height="440" fill="url(#bp-grid-minor)" />
      <rect width="600" height="440" fill="url(#bp-grid-major)" />

      <path d="M600 28 C552 60 512 104 500 158 C491 202 518 238 510 286 C502 332 464 362 452 440 L600 440 Z" fill="url(#bp-water)" stroke="rgba(0,207,232,.35)" strokeWidth="1.4" />
      <path d="M600 28 C552 60 512 104 500 158 C491 202 518 238 510 286 C502 332 464 362 452 440" fill="none" stroke="rgba(0,207,232,.5)" strokeWidth="1" strokeDasharray="2 5" opacity=".7" />
      <path d="M566 120 C540 148 528 182 532 218 C537 252 556 274 550 310 C545 342 526 372 520 412" fill="none" stroke="rgba(0,207,232,.2)" strokeWidth="1.2" />
      <path d="M590 190 C574 212 568 240 572 266 C576 288 588 304 586 326" fill="none" stroke="rgba(0,207,232,.16)" strokeWidth="1.1" />
      <g fill="none" stroke="rgba(0,207,232,.35)" strokeWidth="1.2" strokeLinecap="round">
        <path d="M522 300 q6 -4 12 0 t12 0" />
        <path d="M552 330 q6 -4 12 0 t12 0" />
        <path d="M530 356 q6 -4 12 0 t12 0" />
        <path d="M558 240 q6 -4 12 0 t12 0" />
      </g>

      {CITY_BLOCKS.map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="2.5" fill="#0c1b24" fillOpacity=".86" stroke="#264655" strokeWidth="1" />
      ))}
      <g fill="#12303c" stroke="#2c5263" strokeWidth=".8">
        {CITY_BUILDINGS.map(([x, y, w, h]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx=".6" />
        ))}
      </g>
      <g>
        {CITY_WINDOWS.map(([x, y, fill], index) => (
          <rect key={`${x}-${y}-${index}`} x={x} y={y} width="2.6" height="2.6" fill={fill} opacity=".8" />
        ))}
      </g>

      <path d="M348 92 L486 92 L486 150 L470 216 L386 262 L348 208 Z" fill="url(#bp-fault-hatch)" />
      <path d="M348 92 L486 92 L486 150 L470 216 L386 262 L348 208 Z" fill="rgba(226,81,91,.07)" stroke="rgba(226,81,91,.55)" strokeWidth="1.2" strokeDasharray="6 5" />
      <circle cx="420" cy="172" r="86" fill="url(#bp-fault-glow)" />
      <g fill="#1b1116" stroke="rgba(226,81,91,.3)" strokeWidth=".8">
        <rect x="366" y="164" width="28" height="22" rx=".6" />
        <rect x="402" y="170" width="22" height="26" rx=".6" />
        <rect x="444" y="176" width="26" height="18" rx=".6" />
        <rect x="386" y="208" width="40" height="18" rx=".6" />
      </g>

      {/* Hospital */}
      <rect x="252" y="100" width="60" height="28" rx="2" fill="#0f2f3d" stroke="rgba(0,207,232,.6)" strokeWidth="1.2" />
      <path d="M279 107 h6 v7 h7 v6 h-7 v7 h-6 v-7 h-7 v-6 h7 z" fill="#3fe6f6" />
      <circle cx="262" cy="114" r="5.5" fill="none" stroke="rgba(0,207,232,.55)" strokeWidth="1" />
      <text x="262" y="116.5" textAnchor="middle" fill="#7fd6e6" fontSize="6.5" letterSpacing=".5">H</text>

      {/* Live feeder + hospital backup line */}
      <path d="M122 311 L229 235 L336 153" fill="none" stroke="rgba(0,207,232,.16)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M122 311 L229 235 L336 153" fill="none" stroke="#00d6ef" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M122 311 L229 235 L336 153" fill="none" stroke="#d9fbff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={100} className="city-flow" />
      <path d="M229 235 L229 172 L282 134" fill="none" stroke="rgba(245,158,11,.16)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M229 235 L229 172 L282 134" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M229 235 L229 172 L282 134" fill="none" stroke="#ffe2a8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" pathLength={100} className="city-flow" />

      {/* Faulted feeder */}
      <path d="M336 153 L438 153" fill="none" stroke="rgba(226,81,91,.2)" strokeWidth="8" strokeLinecap="round" />
      <path d="M336 153 L438 153" fill="none" stroke="#e2515b" strokeWidth="1.8" strokeDasharray="6 5" strokeLinecap="round" />
      <g transform="translate(388 153)">
        <circle r="9" fill="#160b0f" stroke="#e2515b" strokeWidth="1.2" className="city-blink" />
        <path d="M-3.4 -3.4 L3.4 3.4 M3.4 -3.4 L-3.4 3.4" stroke="#f08a90" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      <GridNode x={122} y={311} />
      <GridNode x={229} y={235} delay={0.9} />
      <GridNode x={336} y={153} delay={1.8} />
      <g transform="translate(438 153)">
        <circle r="24" fill="url(#bp-fault-glow)" opacity=".7" />
        <circle className="city-ping" r="11" fill="none" stroke="#e2515b" strokeWidth="1.2" />
        <rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="#1a0d12" stroke="#e2515b" strokeWidth="1.6" />
        <circle r="1.8" fill="#e2515b" />
      </g>

      <text x="360" y="117" fill="#f08a90" fontSize="10" fontWeight="600" letterSpacing="1.4">SECTOR 07</text>
      <text x="360" y="131" fill="#c27a80" fontSize="7.5" letterSpacing=".9">FEEDER EF-1 TRIPPED</text>
      <text x="282" y="142" textAnchor="middle" fill="#8fc7d4" fontSize="8" letterSpacing="1.2">HOSPITAL</text>
      <text x="122" y="292" textAnchor="middle" fill="#7fa3b0" fontSize="7.5" letterSpacing="1">SS-01</text>
      <text x="229" y="219" textAnchor="middle" fill="#7fa3b0" fontSize="7.5" letterSpacing="1">SS-02</text>
      <text x="336" y="175" textAnchor="middle" fill="#7fa3b0" fontSize="7.5" letterSpacing="1">SS-03</text>

      <g transform="translate(552 392)" opacity=".75">
        <circle r="13" fill="rgba(7,20,28,.55)" stroke="rgba(0,207,232,.4)" strokeWidth="1" />
        <path d="M0 -8 L3.2 2 L0 .5 L-3.2 2 Z" fill="#00cfe8" />
        <text x="0" y="-17" textAnchor="middle" fill="#7fa3b0" fontSize="8" letterSpacing="1">N</text>
      </g>
    </svg>
  );
}

export function ScenarioGraphic({ id }: { id: ScenarioId }) {
  if (id === 'substation_intrusion') {
    return (
      <svg className="scenario-svg" viewBox="0 0 240 104" aria-hidden="true" focusable="false">
        <rect width="240" height="104" fill="#0a1821" />
        <g stroke="rgba(96,150,170,.13)" strokeWidth=".6">
          {[26, 52, 78].map((y) => <line key={y} x1="0" y1={y} x2="240" y2={y} />)}
          {[48, 96, 144, 192].map((x) => <line key={x} x1={x} y1="0" x2={x} y2="104" />)}
        </g>
        <path d="M22 40 H218" stroke="rgba(0,207,232,.25)" strokeWidth="7" strokeLinecap="round" />
        <path d="M22 40 H218" stroke="#00cfe8" strokeWidth="2" strokeLinecap="round" />
        {[52, 102, 152, 198].map((x, i) => {
          const tone = i === 3 ? '#e2515b' : '#00cfe8';
          return (
            <g key={x}>
              <path d={`M${x} 40 V58`} stroke={tone} strokeWidth="1.5" fill="none" />
              <rect x={x - 6} y="58" width="12" height="12" fill="#0c141a" stroke={tone} strokeWidth="1.5" />
              <path d={`M${x} 70 V76`} stroke={tone} strokeWidth="1.5" />
              <circle cx={x} cy="85" r="9" fill="#0c141a" stroke={tone} strokeWidth="1.5" />
              <circle cx={x} cy="85" r="3" fill={tone} opacity=".85" />
            </g>
          );
        })}
        <path d="M14 92 C44 92 62 74 82 43" fill="none" stroke="#e2515b" strokeWidth="1.6" strokeDasharray="4 3" strokeLinecap="round" />
        <circle cx="84" cy="40" r="12" fill="rgba(226,81,91,.2)" stroke="#e2515b" strokeWidth="1.4" />
        <g transform="translate(84 40)" fill="none" stroke="#f08a90" strokeWidth="1.4">
          <rect x="-4.5" y="-1" width="9" height="7.5" rx="1" />
          <path d="M-2.6 -1 V-3.4 a2.6 2.6 0 0 1 5.2 0 V-1" />
        </g>
        <g transform="translate(206 20)">
          <path d="M0 -9 L9 7 H-9 Z" fill="rgba(245,158,11,.16)" stroke="#f59e0b" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M0 -3 V2" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" />
          <circle cy="4.6" r=".9" fill="#f59e0b" />
        </g>
      </svg>
    );
  }

  if (id === 'chemical_spill_blackout') {
    return (
      <svg className="scenario-svg" viewBox="0 0 240 104" aria-hidden="true" focusable="false">
        <rect width="240" height="104" fill="#0a1821" />
        <g stroke="rgba(96,150,170,.13)" strokeWidth=".6">
          {[26, 52, 78].map((y) => <line key={y} x1="0" y1={y} x2="240" y2={y} />)}
          {[48, 96, 144, 192].map((x) => <line key={x} x1={x} y1="0" x2={x} y2="104" />)}
        </g>
        <path d="M150 104 V78 C154 68 192 62 240 66 V104 Z" fill="rgba(9,58,76,.72)" stroke="rgba(0,207,232,.5)" strokeWidth="1.1" />
        <g fill="none" stroke="rgba(0,207,232,.45)" strokeWidth="1" strokeLinecap="round">
          <path d="M176 90 q5 -3 10 0 t10 0" />
          <path d="M204 78 q5 -3 10 0 t10 0" />
          <path d="M208 94 q5 -3 10 0 t10 0" />
        </g>
        <g fill="none" stroke="rgba(0,207,232,.55)" strokeWidth="1.4" strokeDasharray="3 3" strokeLinecap="round">
          <path d="M156 68 C164 54 188 52 204 60" />
        </g>
        <g transform="translate(170 78)">
          <circle r="4.5" fill="#0c141a" stroke="#00cfe8" strokeWidth="1.2" />
          <circle r="1.4" fill="#00cfe8" />
        </g>
        <g stroke="#5b7382" strokeWidth="1.2">
          <line x1="6" y1="82" x2="148" y2="62" />
          <line x1="8" y1="90" x2="150" y2="70" />
          {[20, 36, 52, 68, 84, 100, 116, 132, 144].map((x) => (
            <line key={x} x1={x} y1={80 - ((x - 20) * 20) / 140} x2={x} y2={88 - ((x - 20) * 20) / 140} strokeWidth="1" />
          ))}
        </g>
        <g transform="translate(88 64) rotate(-8)">
          <rect x="-22" y="-11" width="44" height="15" rx="5" fill="#122b37" stroke="#3a5c6d" strokeWidth="1.2" />
          <circle cx="-12" cy="6" r="3.2" fill="#0a1821" stroke="#5b7382" strokeWidth="1.2" />
          <circle cx="12" cy="6" r="3.2" fill="#0a1821" stroke="#5b7382" strokeWidth="1.2" />
          <path d="M0 -6 l4 7 h-8 z" fill="#f59e0b" />
          <line x1="-18" y1="-11" x2="-18" y2="-15" stroke="#3a5c6d" />
        </g>
        <path d="M112 68 C128 64 134 60 150 62 C166 64 176 72 192 79" fill="none" stroke="rgba(245,158,11,.35)" strokeWidth="5" strokeLinecap="round" />
        <path d="M112 68 C128 64 134 60 150 62 C166 64 176 72 192 79" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="1 6" />
        <g transform="translate(128 32)">
          <path d="M0 -9 L9 7 H-9 Z" fill="rgba(245,158,11,.16)" stroke="#f59e0b" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M0 -3 V2" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" />
          <circle cy="4.6" r=".9" fill="#f59e0b" />
        </g>
      </svg>
    );
  }

  return (
    <svg className="scenario-svg" viewBox="0 0 240 104" aria-hidden="true" focusable="false">
      <rect width="240" height="104" fill="#0a1821" />
      <g stroke="rgba(96,150,170,.13)" strokeWidth=".6">
        {[26, 52, 78].map((y) => <line key={y} x1="0" y1={y} x2="240" y2={y} />)}
        {[48, 96, 144, 192].map((x) => <line key={x} x1={x} y1="0" x2={x} y2="104" />)}
      </g>
      <g fill="#102733" stroke="#2b4f5f" strokeWidth=".8">
        <rect x="14" y="16" width="30" height="18" />
        <rect x="50" y="12" width="22" height="24" />
        <rect x="80" y="20" width="34" height="16" />
        <rect x="22" y="42" width="34" height="16" />
        <rect x="64" y="44" width="22" height="14" />
      </g>
      <g transform="translate(26 36)">
        <rect x="-12" y="-8" width="24" height="16" rx="1.5" fill="#0f2f3d" stroke="#00cfe8" strokeWidth="1" />
        <path d="M-1.5 -5 h3 v3.5 h3.5 v3 h-3.5 v3.5 h-3 v-3.5 h-3.5 v-3 h3.5 z" fill="#3fe6f6" />
      </g>
      <path d="M96 104 C104 86 126 76 152 70 C180 63 204 58 240 50 L240 104 Z" fill="rgba(9,58,76,.72)" stroke="rgba(0,207,232,.55)" strokeWidth="1.2" />
      <g fill="none" stroke="rgba(0,207,232,.5)" strokeWidth="1.1" strokeLinecap="round">
        <path d="M122 92 q6 -4 12 0 t12 0" />
        <path d="M160 82 q6 -4 12 0 t12 0" />
        <path d="M196 74 q6 -4 12 0 t12 0" />
        <path d="M150 96 q6 -4 12 0 t12 0" />
      </g>
      <path d="M170 10 L234 10 L234 44 L206 54 L182 42 L166 26 Z" fill="rgba(226,81,91,.15)" stroke="#e2515b" strokeWidth="1.1" strokeDasharray="4 3" />
      <path d="M196 16 L188 30 L196 30 L190 44 L205 27 L197 27 L203 16 Z" fill="#f08a90" />
      <g transform="translate(136 30)" fill="none" stroke="#8fb7c4" strokeWidth="1.4" strokeLinecap="round">
        <path d="M-10 0 a10 10 0 0 1 17 -6" />
        <path d="M10 0 a10 10 0 0 1 -17 6" />
        <circle r="2" fill="#8fb7c4" stroke="none" />
      </g>
    </svg>
  );
}

function DeviceGlyphs({ dim = false }: { dim?: boolean }) {
  return (
    <g opacity={dim ? 0.28 : 1}>
      <rect x="304" y="20" width="16" height="26" rx="3" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
      <line x1="309" y1="41" x2="315" y2="41" stroke="#3d6375" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="334" y="26" width="26" height="19" rx="2" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
      <path d="M330 62 h28 v10 h4 l-5 4 h-26 l-5 -4 h4 z" fill="#10222d" stroke="#3d6375" strokeWidth="1.2" />
    </g>
  );
}

export function ClassroomNetworkGraphic({ lanEnabled }: { lanEnabled: boolean }) {
  return (
    <svg className="classroom-graphic" viewBox="0 0 420 92" role="img" aria-label={lanEnabled ? 'This computer shares the app with nearby devices over the classroom network' : 'Only this computer can connect; other devices are blocked'}>
      <rect width="420" height="92" rx="4" fill="#0a141b" />
      <g stroke="rgba(96,150,170,.1)" strokeWidth=".6">
        {[23, 46, 69].map((y) => <line key={y} x1="0" y1={y} x2="420" y2={y} />)}
        {[60, 120, 180, 240, 300, 360].map((x) => <line key={x} x1={x} y1="0" x2={x} y2="92" />)}
      </g>

      <g transform="translate(66 36)">
        <rect x="-27" y="-19" width="54" height="35" rx="2.5" fill="#10222d" stroke="#00cfe8" strokeWidth="1.4" />
        <path d="M-9 23 h18 M-4 16 V23 M4 16 V23" stroke="#3d6375" strokeWidth="1.4" fill="none" />
        <rect x="-19" y="-11" width="16" height="3" fill="rgba(0,207,232,.5)" />
        <rect x="-19" y="-4" width="26" height="3" fill="rgba(0,207,232,.28)" />
        <rect x="-19" y="3" width="12" height="3" fill="rgba(0,207,232,.4)" />
        <rect x="8" y="-11" width="11" height="17" rx="1.5" fill="#0c1a22" stroke="rgba(0,207,232,.4)" strokeWidth="1" />
      </g>
      <text x="66" y="79" textAnchor="middle">THIS COMPUTER</text>

      {lanEnabled ? (
        <>
          <g stroke="rgba(0,207,232,.6)" strokeWidth="1.2" fill="none">
            <path d="M96 36 H172" />
            <path d="M226 34 C262 20 274 22 302 30" />
            <path d="M228 38 C258 38 298 36 332 36" />
            <path d="M224 44 C252 54 286 58 328 60" />
          </g>
          <path d="M96 36 H172" stroke="#cbfaff" strokeWidth="1.2" pathLength={100} className="city-flow" fill="none" />
          <g transform="translate(200 40)">
            <circle r="24" fill="rgba(0,207,232,.1)" stroke="rgba(0,207,232,.55)" strokeWidth="1.4" />
            <path d="M-11 -2 a15 15 0 0 1 22 0" fill="none" stroke="#00d6ef" strokeWidth="2" strokeLinecap="round" />
            <path d="M-6 5 a8 8 0 0 1 12 0" fill="none" stroke="#00d6ef" strokeWidth="2" strokeLinecap="round" />
            <circle cy="11" r="2" fill="#00d6ef" />
            <g transform="translate(20 -20)">
              <rect x="-6" y="-2" width="12" height="9" rx="1.5" fill="#0c1a22" stroke="#f6c15a" strokeWidth="1.3" />
              <path d="M-3 -2 V-4.5 a3 3 0 0 1 6 0 V-2" fill="none" stroke="#f6c15a" strokeWidth="1.3" />
            </g>
          </g>
          <text x="200" y="79" textAnchor="middle">CLASSROOM NETWORK</text>
          <DeviceGlyphs />
        </>
      ) : (
        <>
          <line x1="150" y1="8" x2="150" y2="84" stroke="rgba(126,158,174,.4)" strokeDasharray="3 4" strokeWidth="1.2" />
          <line x1="98" y1="36" x2="184" y2="36" stroke="rgba(126,158,174,.4)" strokeDasharray="4 4" strokeWidth="1.2" />
          <g transform="translate(222 38)">
            <circle r="17" fill="rgba(226,81,91,.12)" stroke="#e2515b" strokeWidth="1.4" />
            <path d="M-5.5 -5.5 L5.5 5.5 M5.5 -5.5 L-5.5 5.5" stroke="#f08a90" strokeWidth="2" strokeLinecap="round" />
          </g>
          <text x="222" y="74" textAnchor="middle" fill="#d9757b">OTHER DEVICES BLOCKED</text>
          <DeviceGlyphs dim />
        </>
      )}
      <text x="390" y="79" textAnchor="middle">GUESTS</text>
    </svg>
  );
}
