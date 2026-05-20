import { useSimStore } from '../store';
import Knob from './Knob';
import { DARK_INSTR, LIGHT_INSTR } from './instrTheme';

const CX = 100, CY = 100, R = 84;
const LABELS: Record<number, string> = {
  0: 'N', 30: '3', 60: '6', 90: 'E',
  120: '12', 150: '15', 180: 'S', 210: '21',
  240: '24', 270: 'W', 300: '30', 330: '33',
};

function tick(deg: number) {
  const rad = (deg * Math.PI) / 180;
  const major = deg % 30 === 0;
  const r1 = major ? 62 : 71;
  const sin = Math.sin(rad), cos = Math.cos(rad);
  const label = LABELS[deg];
  const cardinal = label === 'N' || label === 'E' || label === 'S' || label === 'W';
  return {
    x1: CX + r1 * sin, y1: CY - r1 * cos,
    x2: CX + R * sin,  y2: CY - R * cos,
    lx: CX + (major ? 50 : 57) * sin,
    ly: CY - (major ? 50 : 57) * cos,
    label, major, cardinal,
    sw: major ? 1.5 : 1,
  };
}

const TICKS = Array.from({ length: 36 }, (_, i) => tick(i * 10));
const fmt3  = (v: number) => String(Math.round(((v % 360) + 360) % 360)).padStart(3, '0');

export default function HSI() {
  const heading   = useSimStore(s => s.aircraft.heading);
  const hdgBug    = useSimStore(s => s.hdgBug);
  const theme     = useSimStore(s => s.theme);
  const setHdgBug = useSimStore(s => s.setHdgBug);
  const setHdg    = useSimStore(s => s.setAircraftHeading);
  const C = theme === 'light' ? LIGHT_INSTR : DARK_INSTR;

  const br = (hdgBug * Math.PI) / 180;
  const bx = CX + 80 * Math.sin(br);
  const by = CY - 80 * Math.cos(br);
  const px = Math.cos(br), py = Math.sin(br);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <span style={{ fontFamily: "'Rajdhani', sans-serif", fontSize: 11, color: C.labelDim, letterSpacing: 2 }}>
        HSI
      </span>

      <svg width={200} height={200} viewBox="0 0 200 200" style={{ display: 'block' }}>
        <circle cx={CX} cy={CY} r={98} fill={C.bezelFill} stroke={C.bezelStroke} strokeWidth={2} />
        <circle cx={CX} cy={CY} r={R + 3} fill={C.faceFill} />

        <g transform={`rotate(${-heading}, ${CX}, ${CY})`}>
          <circle cx={CX} cy={CY} r={R} fill="none" stroke={C.faceStroke} strokeWidth={1} />

          {TICKS.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
              stroke={t.major ? C.tickMajor : C.tickMinor} strokeWidth={t.sw} />
          ))}

          {TICKS.filter(t => t.major && t.label).map((t, i) => (
            <text key={i} x={t.lx} y={t.ly + 4} textAnchor="middle"
              fill={t.label === 'N' ? C.textN : C.text}
              fontFamily="'Rajdhani', sans-serif"
              fontSize={t.cardinal ? 13 : 10}
              fontWeight="bold">
              {t.label}
            </text>
          ))}

          {/* Heading bug */}
          <polyline
            points={`${bx - 7 * px},${by - 7 * py} ${bx - 7 * px + 8 * Math.sin(br)},${by - 7 * py - 8 * Math.cos(br)} ${bx + 7 * px + 8 * Math.sin(br)},${by + 7 * py - 8 * Math.cos(br)} ${bx + 7 * px},${by + 7 * py}`}
            fill="#ff8833" stroke="#ff8833" strokeWidth={1.5} strokeLinejoin="round" opacity={0.95} />
        </g>

        {/* Fixed aircraft symbol */}
        <line x1={CX} y1={CY - 22} x2={CX} y2={CY + 20} stroke={C.text} strokeWidth={2} strokeLinecap="round" />
        <line x1={CX - 24} y1={CY + 2} x2={CX + 24} y2={CY + 2} stroke={C.text} strokeWidth={2} strokeLinecap="round" />
        <line x1={CX - 10} y1={CY + 18} x2={CX + 10} y2={CY + 18} stroke={C.text} strokeWidth={1.5} strokeLinecap="round" />

        <polygon points={`${CX},${CY - R + 10} ${CX - 6},${CY - R - 4} ${CX + 6},${CY - R - 4}`}
          fill={C.indexFill} opacity={0.6} />

        <rect x={76} y={5} width={48} height={19} rx={2} fill={C.infoFill} stroke={C.faceStroke} strokeWidth={1} />
        <text x={CX} y={19} textAnchor="middle" fill={C.text}
          fontFamily="'Share Tech Mono', monospace" fontSize={13} fontWeight="bold">
          {fmt3(heading)}°
        </text>
      </svg>

      <div style={{ display: 'flex', gap: 36, alignItems: 'flex-end' }}>
        <Knob label="HDG BUG" value={hdgBug} format={fmt3}
          onDelta={d => setHdgBug(hdgBug + d)} color="#ff8833" size={40} />
        <Knob label="HEADING" value={heading} format={fmt3}
          onDelta={d => setHdg(heading + d)} color="#a0c0ff" size={40} />
      </div>
    </div>
  );
}
