import { useSimStore } from '../store';

const NAV1_COLOR = '#4a9eff';
const NAV2_COLOR = '#ff8833';
const NDB_COLOR  = '#ffaa22';

export default function NavRadioSelector() {
  const stations   = useSimStore(s => s.stations);
  const navRadios  = useSimStore(s => s.navRadios);
  const ndbs       = useSimStore(s => s.ndbs);
  const adfNdbId   = useSimStore(s => s.adfNdbId);
  const setNav     = useSimStore(s => s.setNavStation);
  const setAdf     = useSimStore(s => s.setAdfNdb);

  const nav1 = navRadios.find(r => r.id === 'nav1')!;
  const nav2 = navRadios.find(r => r.id === 'nav2')!;

  const btnStyle = (active: boolean, color: string): React.CSSProperties => ({
    padding: '4px 10px',
    borderRadius: 3,
    border: `1px solid ${active ? color : '#2a3a5a'}`,
    background: active ? `${color}22` : 'transparent',
    color: active ? color : '#4a6a8a',
    fontFamily: "'Rajdhani', sans-serif",
    fontSize: 12, fontWeight: 700, letterSpacing: 1,
    cursor: 'pointer',
  });

  const label = (_text: string, color: string): React.CSSProperties => ({
    fontFamily: "'Rajdhani', sans-serif",
    fontSize: 10, color, letterSpacing: 2, marginBottom: 4,
    textTransform: 'uppercase' as const,
  });

  const row: React.CSSProperties = { display: 'flex', gap: 4, flexWrap: 'wrap' };

  return (
    <div style={{
      width: '100%', padding: '8px 12px',
      borderTop: '1px solid #1a2a3a',
      display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      {/* NAV1 */}
      <div>
        <div style={label('NAV1', NAV1_COLOR)}>NAV 1</div>
        <div style={row}>
          {stations.map(st => (
            <button key={st.id} onClick={() => setNav('nav1', st.id)}
              style={btnStyle(nav1.stationId === st.id, NAV1_COLOR)}>
              {st.name}
            </button>
          ))}
        </div>
      </div>

      {/* NAV2 */}
      <div>
        <div style={label('NAV2', NAV2_COLOR)}>NAV 2</div>
        <div style={row}>
          {stations.map(st => (
            <button key={st.id} onClick={() => setNav('nav2', st.id)}
              style={btnStyle(nav2.stationId === st.id, NAV2_COLOR)}>
              {st.name}
            </button>
          ))}
        </div>
      </div>

      {/* ADF */}
      <div>
        <div style={label('ADF', NDB_COLOR)}>ADF</div>
        <div style={row}>
          {ndbs.map(ndb => (
            <button key={ndb.id} onClick={() => setAdf(ndb.id)}
              style={btnStyle(adfNdbId === ndb.id, NDB_COLOR)}>
              {ndb.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
