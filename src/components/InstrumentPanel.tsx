import { useState } from 'react';
import { useSimStore } from '../store';
import HSI from './HSI';
import CDI from './CDI';
import ADF from './ADF';
import HelpOverlay from './HelpOverlay';

export const PANEL_WIDTH = 520;
export const PANEL_HEIGHT_NARROW = 330;

const btnBase: React.CSSProperties = {
  padding: '5px 10px',
  border: '1px solid var(--border-strong)',
  background: 'transparent',
  color: 'var(--text-dim)',
  fontFamily: "'Rajdhani', sans-serif",
  fontSize: 11, fontWeight: 700, letterSpacing: 1,
  cursor: 'pointer', borderRadius: 3,
  flexShrink: 0,
};

interface Props {
  onNewMap: () => void;
  narrow?: boolean;
}

export default function InstrumentPanel({ onNewMap, narrow }: Props) {
  const playing     = useSimStore(s => s.playing);
  const speed       = useSimStore(s => s.speed);
  const theme       = useSimStore(s => s.theme);
  const togglePlay  = useSimStore(s => s.togglePlaying);
  const toggleTheme = useSimStore(s => s.toggleTheme);
  const setSpeed    = useSimStore(s => s.setSpeed);
  const [showHelp, setShowHelp] = useState(false);

  const panelStyle: React.CSSProperties = narrow
    ? {
        position: 'absolute', bottom: 0, left: 0, right: 0,
        height: PANEL_HEIGHT_NARROW,
        background: 'var(--bg-panel)',
        borderTop: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column',
        overflowX: 'hidden', overflowY: 'hidden',
      }
    : {
        position: 'absolute', top: 0, right: 0, bottom: 0,
        width: PANEL_WIDTH,
        background: 'var(--bg-panel)',
        borderLeft: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column',
        overflowY: 'auto', overflowX: 'hidden',
      };

  return (
    <>
    <div style={panelStyle}>
      {/* ── Top toolbar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '6px 8px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg-panel-header)',
        flexShrink: 0,
      }}>
        <button onClick={onNewMap}
          style={{ ...btnBase, color: '#4aefcc', borderColor: '#2a7a6a', background: '#4aefcc14' }}>
          ⟳ RANDOM
        </button>

        <button onClick={togglePlay}
          style={{
            ...btnBase,
            color: playing ? '#ff8833' : '#a0c0ff',
            borderColor: playing ? '#7a4a20' : '#2a4a7a',
            background: playing ? '#ff883314' : '#4a9eff14',
          }}>
          {playing ? '⏸ PAUSE' : '▶ FLY'}
        </button>

        {/* Speed control */}
        <div style={{
          display: 'flex', alignItems: 'center',
          border: '1px solid var(--border-strong)', borderRadius: 3, overflow: 'hidden',
        }}>
          <button onClick={() => setSpeed(speed - 10)}
            style={{ ...btnBase, border: 'none', borderRadius: 0, padding: '5px 8px', letterSpacing: 0 }}>−</button>
          <span style={{
            fontFamily: "'Share Tech Mono', monospace",
            fontSize: 11, color: 'var(--text-mono)',
            padding: '0 6px', minWidth: 56, textAlign: 'center',
            borderLeft: '1px solid var(--border-strong)', borderRight: '1px solid var(--border-strong)',
          }}>{speed} KT</span>
          <button onClick={() => setSpeed(speed + 10)}
            style={{ ...btnBase, border: 'none', borderRadius: 0, padding: '5px 8px', letterSpacing: 0 }}>+</button>
        </div>

        <div style={{ flex: 1 }} />
        <button style={btnBase} onClick={toggleTheme}>
          {theme === 'dark' ? 'LIGHT' : 'DARK'}
        </button>
        <button style={btnBase} onClick={() => setShowHelp(true)}>? HELP</button>
      </div>

      {narrow ? (
        /* ── Narrow: single horizontal scrolling row ── */
        <div style={{
          display: 'flex', flex: 1,
          gap: 0, padding: '8px 4px',
          overflowX: 'auto', overflowY: 'hidden',
          alignItems: 'flex-start',
        }}>
          <div style={{ padding: '0 8px', flexShrink: 0 }}><HSI /></div>
          <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)', flexShrink: 0 }} />
          <div style={{ padding: '0 8px', flexShrink: 0 }}><CDI radioId="nav1" /></div>
          <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)', flexShrink: 0 }} />
          <div style={{ padding: '0 8px', flexShrink: 0 }}><CDI radioId="nav2" /></div>
          <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)', flexShrink: 0 }} />
          <div style={{ padding: '0 8px', flexShrink: 0 }}><ADF /></div>
        </div>
      ) : (
        /* ── Wide: two columns ── */
        <div style={{ display: 'flex', flex: 1, padding: 8 }}>
          {/* Left column: HSI + ADF */}
          <div style={{
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 10,
            width: 218, flexShrink: 0,
            borderRight: '1px solid var(--border)',
            paddingRight: 8,
          }}>
            <HSI />
            <div style={{ width: '100%', height: 1, background: 'var(--border)', flexShrink: 0 }} />
            <ADF />
          </div>

          {/* Right column: CDI 1 + CDI 2 */}
          <div style={{
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 10,
            flex: 1, paddingLeft: 8,
          }}>
            <CDI radioId="nav1" />
            <div style={{ width: '100%', height: 1, background: 'var(--border)', flexShrink: 0 }} />
            <CDI radioId="nav2" />
          </div>
        </div>
      )}
    </div>

    {showHelp && <HelpOverlay onClose={() => setShowHelp(false)} />}
    </>
  );
}
