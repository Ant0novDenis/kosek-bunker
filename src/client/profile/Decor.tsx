import { useProfile, type Skin } from './profileStore'

/** Фон и декоративная тема этого устройства: позади всего, клики не перехватывает. */
export function Decor() {
  const background = useProfile((s) => s.background)
  const skin = useProfile((s) => s.skin)
  if (!background && skin === 'none') return null
  return (
    <div className="decor" aria-hidden="true">
      {background && <div className="decor-bg" style={{ backgroundImage: `url("${background}")` }} />}
      {skin !== 'none' && <SkinArt skin={skin} />}
    </div>
  )
}

function SkinArt({ skin }: { skin: Exclude<Skin, 'none'> }) {
  switch (skin) {
    case 'dwarf':
      return <DwarfPillar />
    case 'sakura':
      return <Sakura />
    case 'vault':
      return <Vault />
    case 'forest':
      return <Forest />
  }
}

/** Каменная колонна слева: капитель, кладка с золотыми поясами и рунами, база. */
function DwarfPillar() {
  return (
    <div className="skin-dwarf">
      <svg className="pillar-cap" viewBox="0 0 96 120" preserveAspectRatio="none">
        <defs>
          <linearGradient id="dw-stone" x1="0" x2="1">
            <stop offset="0" stopColor="#3b3833" />
            <stop offset="0.45" stopColor="#6d675d" />
            <stop offset="1" stopColor="#2c2a26" />
          </linearGradient>
          <linearGradient id="dw-gold" x1="0" x2="1">
            <stop offset="0" stopColor="#7a5a1c" />
            <stop offset="0.5" stopColor="#e3b553" />
            <stop offset="1" stopColor="#6b4e17" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="96" height="26" fill="url(#dw-stone)" />
        <rect x="0" y="26" width="96" height="8" fill="url(#dw-gold)" />
        <polygon points="4,34 92,34 82,70 14,70" fill="url(#dw-stone)" />
        <polygon points="14,70 82,70 78,82 18,82" fill="url(#dw-gold)" />
        <path d="M30 44 L48 60 L66 44 M48 44 V60" stroke="#e3b553" strokeWidth="3" fill="none" />
        <rect x="18" y="82" width="60" height="38" fill="url(#dw-stone)" />
      </svg>
      <div className="pillar-shaft" />
      <svg className="pillar-base" viewBox="0 0 96 90" preserveAspectRatio="none">
        <rect x="18" y="0" width="60" height="22" fill="url(#dw-stone)" />
        <polygon points="18,22 78,22 82,32 14,32" fill="url(#dw-gold)" />
        <polygon points="14,32 82,32 92,62 4,62" fill="url(#dw-stone)" />
        <rect x="0" y="62" width="96" height="28" fill="url(#dw-stone)" />
        <rect x="0" y="62" width="96" height="5" fill="url(#dw-gold)" />
      </svg>
    </div>
  )
}

const BLOSSOMS: [number, number, number][] = [
  [210, 120, 26], [250, 95, 22], [300, 130, 28], [350, 100, 20], [395, 140, 24], [440, 110, 18],
  [170, 170, 24], [140, 230, 22], [260, 180, 18], [330, 175, 20], [480, 150, 16], [120, 300, 20],
  [205, 60, 16], [520, 120, 14], [90, 380, 18],
]

/** Ветка сакуры из левого угла и падающие лепестки. */
function Sakura() {
  return (
    <div className="skin-sakura">
      <svg className="sakura-tree" viewBox="0 0 560 720" preserveAspectRatio="xMinYMax meet">
        <path
          d="M0 720 C40 600 60 520 70 430 C80 340 110 260 170 190 C220 135 300 110 440 115 M110 300 C150 280 200 240 250 180 M170 190 C190 150 210 100 205 60 M300 125 C340 140 380 150 480 150 M70 430 C80 400 95 390 120 300"
          stroke="#4a2e2a"
          strokeWidth="14"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M0 720 C30 640 45 560 52 470" stroke="#4a2e2a" strokeWidth="34" strokeLinecap="round" fill="none" />
        {BLOSSOMS.map(([x, y, r], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={r} fill="#f6b7c8" opacity="0.85" />
            <circle cx={x + r * 0.5} cy={y - r * 0.3} r={r * 0.7} fill="#fbd3de" opacity="0.9" />
            <circle cx={x - r * 0.4} cy={y + r * 0.2} r={r * 0.25} fill="#e98aa5" />
          </g>
        ))}
      </svg>
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className="petal" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 1.7) % 12}s`, animationDuration: `${10 + (i % 5) * 2}s` }} />
      ))}
    </div>
  )
}

/** Бункер: полосы опасности сверху и снизу, заклёпки, гермодверь в углу. */
function Vault() {
  return (
    <div className="skin-vault">
      <div className="hazard top" />
      <div className="hazard bottom" />
      <svg className="vault-door" viewBox="0 0 300 300">
        <circle cx="150" cy="150" r="140" fill="#4b5157" stroke="#2b2f33" strokeWidth="12" />
        <circle cx="150" cy="150" r="104" fill="#5c636a" stroke="#3a3f44" strokeWidth="6" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2
          return <circle key={i} cx={150 + Math.cos(a) * 122} cy={150 + Math.sin(a) * 122} r="6" fill="#2b2f33" />
        })}
        <circle cx="150" cy="150" r="30" fill="#3a3f44" />
        {[0, 60, 120].map((deg) => (
          <rect key={deg} x="144" y="70" width="12" height="160" rx="6" fill="#2b2f33" transform={`rotate(${deg} 150 150)`} />
        ))}
      </svg>
    </div>
  )
}

/** Лес: ели в два ряда внизу и бледное солнце. */
function Forest() {
  // Ели из трёх ярусов; высота и шаг меняются, чтобы линия не казалась ровной.
  const tree = (x: number, h: number) => {
    const w = h * 0.5
    const tier = (top: number, bottom: number, half: number) => `M${x} ${300 - top} L${x + half} ${300 - bottom} L${x - half} ${300 - bottom} Z`
    return [tier(h, h * 0.55, w * 0.32), tier(h * 0.78, h * 0.3, w * 0.42), tier(h * 0.55, h * 0.08, w * 0.5), `M${x - 4} 300 h8 v${-h * 0.1} h-8 Z`].join(' ')
  }
  const back = Array.from({ length: 22 }, (_, i) => tree(i * 52 + ((i * 29) % 24), 60 + ((i * 37) % 40))).join(' ')
  const front = Array.from({ length: 14 }, (_, i) => tree(30 + i * 80 + ((i * 41) % 30), 95 + ((i * 53) % 55))).join(' ')
  return (
    <div className="skin-forest">
      <span className="moon" />
      <svg className="forest-line" viewBox="0 0 1100 300" preserveAspectRatio="xMidYMax slice">
        <path d={back} fill="#3d5a48" />
        <path d={front} fill="#1f3328" />
        <rect x="0" y="294" width="1100" height="6" fill="#1f3328" />
      </svg>
    </div>
  )
}
