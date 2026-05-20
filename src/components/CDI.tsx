import { useSimStore } from '../store';
import { hexCenter } from '../nav/hexCenter';
import { cdiDeflectionDeg, cdiDots, toFromFlag } from '../nav/navMath';
import Knob from './Knob';
import { DARK_INSTR, LIGHT_INSTR } from './instrTheme';

const NAV1_COLOR = '#4a9eff';
const NAV2_COLOR = '#ff8833';
const CX = 90, CY = 90, R = 78;
const DOT_PX = 13;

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
    lx: CX + 50 * sin, ly: CY - 50 * cos,
    label, major, cardinal,
    sw: major ? 1.5 : 1,
  };
}

const TICKS = Array.from({ length: 36 }, (_, i) => tick(i * 10));
const fmt3  = (v: number) => String(Math.round(((v % 360) + 360) % 360)).padStart(3, '0');

interface Props { radioId: 'nav1' | 'nav2' }

export default function CDI({ radioId }: Props) {
  const aircraft  = useSimStore(s => s.aircraft);
  const stations  = useSimStore(s => s.stations);
  const navRadios = useSimStore(s => s.navRadios);
  const theme     = useSimStore(s => s.theme);
  const setObs    = useSimStore(s => s.setObs);
  const setNav    = useSimStore(s => s.setNavStation);
  const C = theme === 'light' ? LIGHT_INSTR : DARK_INSTR;

  const radio   = navRadios.find(r => r.id === radioId)!;
  const station = stations.find(s => s.id === radio.stationId);
  const { obs } = radio;
  const color   = radioId === 'nav1' ? NAV1_COLOR : NAV2_COLOR;

  let dots = 0;
  let flag: 'TO' | 'FROM' | 'OFF' = 'OFF';
  if (station) {
    const stnWorld = hexCenter(station.col, station.row);
    dots = cdiDots(cdiDeflectionDeg(obs, aircraft, stnWorld));
    flag = toFromFlag(obs, aircraft, stnWorld);
  }

  const needleX = Math.max(CX - 4 * DOT_PX, Math.min(CX + 4 * DOT_PX, CX + dots * DOT_PX));

  const btnStyle = (active: boolean): React.CSSProperties => ({
    padding: '4px 12px', borderRadius: 3,
    border: `1px solid ${active ? color : C.btnBorder}`,
    background: active ? `${color}22` : 'transparent',
    color: active ? color : C.btnText,
    fontFamily: "'Rajdhani', sans-serif",
    fontSize: 12, fontWeight: 700, letterSpacing: 1, cursor: 'pointer',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
      <span style={{ fontFamily: "'Rajdhani', sans-serif", fontSize: 11, color: C.labelDim, letterSpacing: 2 }}>
        {radioId === 'nav1' ? 'CDI 1' : 'CDI 2'}
      </span>

      <svg width={180} height={180} viewBox="0 0 180 180" style={{ display: 'block' }}>
        <circle cx={CX} cy={CY} r={88} fill={C.bezelFill} stroke={C.bezelStroke} strokeWidth={2} />
        <circle cx={CX} cy={CY} r={R + 2} fill={C.faceFill} />

        <g transform={`rotate(${-obs}, ${CX}, ${CY})`}>
          <circle cx={CX} cy={CY} r={R} fill="none" stroke={C.faceStroke} strokeWidth={1} />

          {TICKS.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
              stroke={t.major ? C.tickMajor : C.tickMinor} strokeWidth={t.sw} />
          ))}

          {TICKS.filter(t => t.major && t.label).map((t, i) => (
            <text key={i} x={t.lx} y={t.ly + 4} textAnchor="middle"
              fill={t.label === 'N' ? C.textN : C.text}
              fontFamily="'Rajdhani', sans-serif"
              fontSize={t.cardinal ? 12 : 10} fontWeight="bold">
              {t.label}
            </text>
          ))}
        </g>

        <polygon points={`${CX},${CY - R + 11} ${CX - 6},${CY - R - 3} ${CX + 6},${CY - R - 3}`}
          fill={color} opacity={0.9} />

        <line x1={CX - 58} y1={CY} x2={CX + 58} y2={CY} stroke={C.courseBar} strokeWidth={1.5} />

        {[-4, -2, 2, 4].map(d => (
          <circle key={d} cx={CX + d * DOT_PX} cy={CY} r={3.5}
            fill={C.dotFill} stroke={C.dotStroke} strokeWidth={1} />
        ))}

        <rect x={CX - 1.5} y={CY - 30} width={3} height={60} fill={C.courseBar} opacity={0.8} />
        <rect x={needleX - 2.5} y={CY - 30} width={5} height={60} fill={color} rx={1.5} />

        <rect x={CX - 28} y={CY + 38} width={56} height={18} rx={3}
          fill={flag === 'OFF' ? C.flagOff : C.infoFill}
          stroke={flag === 'OFF' ? C.faceStroke : color}
          strokeWidth={flag === 'OFF' ? 0.5 : 1.2} />
        <text x={CX} y={CY + 51} textAnchor="middle"
          fill={flag === 'OFF' ? C.courseBar : color}
          fontFamily="'Rajdhani', sans-serif" fontSize={13} fontWeight="bold" letterSpacing={3}>
          {flag}
        </text>

        <rect x={CX - 42} y={4} width={84} height={18} rx={2}
          fill={C.infoFill} stroke={color} strokeWidth={0.8} />
        <text x={CX - 38} y={17} fill={C.infoText}
          fontFamily="'Rajdhani', sans-serif" fontSize={11} fontWeight="bold">
          {station ? station.name : '--'}
        </text>
        <text x={CX + 40} y={17} textAnchor="end" fill={color}
          fontFamily="'Share Tech Mono', monospace" fontSize={11} fontWeight="bold">
          {fmt3(obs)}°
        </text>
      </svg>

      <Knob label="OBS" value={obs} format={fmt3}
        onDelta={d => setObs(radioId, obs + d)} color={color} size={36} />

      <div style={{ display: 'flex', gap: 6 }}>
        {stations.map(st => (
          <button key={st.id} onClick={() => setNav(radioId, st.id)}
            style={btnStyle(radio.stationId === st.id)}>
            ● {st.name}
          </button>
        ))}
      </div>
    </div>
  );
}
