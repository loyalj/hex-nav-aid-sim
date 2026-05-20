import { useSimStore } from '../store';
import { hexCenter } from '../nav/hexCenter';
import { adfRelBearing } from '../nav/navMath';
import Knob from './Knob';
import { DARK_INSTR, LIGHT_INSTR } from './instrTheme';

const CX = 90, CY = 90, R = 78;
const CARD_LABELS: Record<number, string> = {
  0: 'N', 30: '3', 60: '6', 90: 'E',
  120: '12', 150: '15', 180: 'S', 210: '21',
  240: '24', 270: 'W', 300: '30', 330: '33',
};
const NDB_COLOR = '#ffaa22';
const fmt3 = (v: number) => String(Math.round(((v % 360) + 360) % 360)).padStart(3, '0');

function cardTick(deg: number) {
  const rad = (deg * Math.PI) / 180;
  const major = deg % 30 === 0;
  const r1 = major ? 60 : 68;
  const sin = Math.sin(rad), cos = Math.cos(rad);
  const label = CARD_LABELS[deg];
  const cardinal = label === 'N' || label === 'E' || label === 'S' || label === 'W';
  return {
    x1: CX + r1 * sin, y1: CY - r1 * cos,
    x2: CX + R * sin,  y2: CY - R * cos,
    lx: CX + 50 * sin, ly: CY - 50 * cos,
    label, major, cardinal,
  };
}
const TICKS = Array.from({ length: 36 }, (_, i) => cardTick(i * 10));

export default function ADF() {
  const aircraft = useSimStore(s => s.aircraft);
  const ndbs     = useSimStore(s => s.ndbs);
  const adfNdbId = useSimStore(s => s.adfNdbId);
  const adfCard  = useSimStore(s => s.adfCard);
  const theme    = useSimStore(s => s.theme);
  const setCard  = useSimStore(s => s.setAdfCard);
  const setAdf   = useSimStore(s => s.setAdfNdb);
  const C = theme === 'light' ? LIGHT_INSTR : DARK_INSTR;

  const ndb = ndbs.find(n => n.id === adfNdbId);
  let relBearing = 0;
  if (ndb) {
    const ndbWorld = hexCenter(ndb.col, ndb.row);
    relBearing = adfRelBearing(aircraft, ndbWorld);
  }

  const nRad = (relBearing * Math.PI) / 180;
  const tipX = CX + (R - 8) * Math.sin(nRad);
  const tipY = CY - (R - 8) * Math.cos(nRad);
  const tailX = CX - 28 * Math.sin(nRad);
  const tailY = CY + 28 * Math.cos(nRad);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <span style={{ fontFamily: "'Rajdhani', sans-serif", fontSize: 11, color: C.labelDim, letterSpacing: 2 }}>
        ADF
      </span>

      <svg width={180} height={180} viewBox="0 0 180 180" style={{ display: 'block' }}>
        <circle cx={CX} cy={CY} r={88} fill={C.bezelFill} stroke={C.bezelStroke} strokeWidth={2} />
        <circle cx={CX} cy={CY} r={R + 2} fill={C.faceFill} />

        <g transform={`rotate(${-adfCard}, ${CX}, ${CY})`}>
          <circle cx={CX} cy={CY} r={R} fill="none" stroke={C.faceStroke} strokeWidth={1} />

          {TICKS.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
              stroke={t.major ? C.tickMajor : C.tickMinor} strokeWidth={t.major ? 1.5 : 1} />
          ))}

          {TICKS.filter(t => t.major && t.label).map((t, i) => (
            <text key={i} x={t.lx} y={t.ly + 4} textAnchor="middle"
              fill={t.label === 'N' ? C.textN : C.text}
              fontFamily="'Rajdhani', sans-serif"
              fontSize={t.cardinal ? 12 : 9} fontWeight="bold">
              {t.label}
            </text>
          ))}
        </g>

        <polygon points={`${CX},${CY - R + 9} ${CX - 5},${CY - R - 3} ${CX + 5},${CY - R - 3}`}
          fill={C.indexFill} opacity={0.5} />

        {ndb && (
          <>
            <polygon
              points={`${tipX},${tipY} ${CX - 5 * Math.cos(nRad)},${CY + 5 * Math.sin(nRad)} ${CX + 5 * Math.cos(nRad)},${CY - 5 * Math.sin(nRad)}`}
              fill={NDB_COLOR} />
            <line x1={CX} y1={CY} x2={tailX} y2={tailY}
              stroke={NDB_COLOR} strokeWidth={2} opacity={0.5} />
          </>
        )}

        <circle cx={CX} cy={CY} r={4} fill={C.centerDot} />
        <circle cx={CX} cy={CY} r={2} fill={C.centerHole} />

        <rect x={55} y={4} width={70} height={18} rx={2} fill={C.infoFill} stroke={NDB_COLOR} strokeWidth={0.8} />
        <text x={CX} y={17} textAnchor="middle" fill={NDB_COLOR}
          fontFamily="'Share Tech Mono', monospace" fontSize={11} fontWeight="bold">
          {ndb ? `${ndb.name} ${ndb.freq}` : 'NO NDB'}
        </text>
      </svg>

      <Knob label="CARD" value={adfCard} format={fmt3}
        onDelta={d => setCard(adfCard + d)} color={NDB_COLOR} size={36} />

      <div style={{ display: 'flex', gap: 6 }}>
        {ndbs.map(ndb => (
          <button key={ndb.id} onClick={() => setAdf(ndb.id)}
            style={{
              padding: '4px 12px', borderRadius: 3,
              border: `1px solid ${adfNdbId === ndb.id ? NDB_COLOR : C.btnBorder}`,
              background: adfNdbId === ndb.id ? `${NDB_COLOR}22` : 'transparent',
              color: adfNdbId === ndb.id ? NDB_COLOR : C.btnText,
              fontFamily: "'Rajdhani', sans-serif",
              fontSize: 12, fontWeight: 700, letterSpacing: 1, cursor: 'pointer',
            }}>
            ● {ndb.name}
          </button>
        ))}
      </div>
    </div>
  );
}
