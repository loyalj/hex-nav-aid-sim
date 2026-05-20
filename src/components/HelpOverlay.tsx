const S = {
  backdrop: {
    position: 'fixed', inset: 0, zIndex: 100,
    background: 'var(--bg-overlay)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as React.CSSProperties,

  card: {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-strong)',
    borderRadius: 6,
    padding: '24px 28px',
    maxWidth: 540, width: '90vw',
    maxHeight: '80vh',
    overflowY: 'auto' as const,
    color: 'var(--text-secondary)',
    fontFamily: "'Rajdhani', sans-serif",
  } as React.CSSProperties,

  title: {
    fontFamily: "'Rajdhani', sans-serif",
    fontSize: 18, fontWeight: 700, letterSpacing: 4,
    color: 'var(--text-primary)', marginBottom: 20,
  } as React.CSSProperties,

  section: {
    marginBottom: 18,
  } as React.CSSProperties,

  sectionTitle: {
    fontSize: 11, fontWeight: 700, letterSpacing: 3,
    color: 'var(--text-section)', marginBottom: 8,
    borderBottom: '1px solid var(--border)', paddingBottom: 4,
  } as React.CSSProperties,

  row: {
    display: 'flex', gap: 10, marginBottom: 5, fontSize: 12, lineHeight: 1.5,
  } as React.CSSProperties,

  key: {
    fontFamily: "'Share Tech Mono', monospace",
    fontSize: 10, color: 'var(--text-key)',
    background: 'var(--bg-inset)', border: '1px solid var(--border-key)',
    borderRadius: 3, padding: '1px 6px',
    flexShrink: 0, alignSelf: 'flex-start', marginTop: 1,
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  close: {
    marginTop: 20,
    padding: '6px 20px',
    background: 'transparent',
    border: '1px solid var(--border-strong)',
    borderRadius: 3, color: 'var(--text-dim)',
    fontFamily: "'Rajdhani', sans-serif",
    fontSize: 12, fontWeight: 700, letterSpacing: 2,
    cursor: 'pointer',
    display: 'block', marginLeft: 'auto',
  } as React.CSSProperties,
};

function Row({ label, desc }: { label: string; desc: string }) {
  return (
    <div style={S.row}>
      <span style={S.key}>{label}</span>
      <span>{desc}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={S.section}>
      <div style={S.sectionTitle}>{title}</div>
      {children}
    </div>
  );
}

interface Props { onClose: () => void }

export default function HelpOverlay({ onClose }: Props) {
  return (
    <div style={S.backdrop} onClick={onClose}>
      <div style={S.card} onClick={e => e.stopPropagation()}>
        <div style={S.title}>HOW TO USE</div>

        <Section title="MAP">
          <Row label="Click marker" desc="Select the aircraft, a VOR, or an NDB" />
          <Row label="Drag marker"  desc="Move it freely; snaps to hex on release" />
          <Row label="Scroll wheel" desc="Zoom in / out" />
          <Row label="Right-drag"  desc="Pan the camera" />
          <Row label="ESC"         desc="Deselect current marker" />
        </Section>

        <Section title="CONTROLS">
          <Row label="⟳ RANDOM"   desc="Generate a new random map with new station positions" />
          <Row label="▶ FLY"      desc="Start flying along the current heading" />
          <Row label="⏸ PAUSE"    desc="Stop the aircraft" />
          <Row label="− / +"      desc="Decrease / increase airspeed by 10 kt (60–500 kt)" />
          <Row label="LIGHT/DARK" desc="Toggle day / night panel theme" />
        </Section>

        <Section title="KEYBOARD (while flying)">
          <Row label="A / D" desc="Turn left / right at 45°/sec" />
          <Row label="W / S" desc="Increase / decrease airspeed" />
        </Section>

        <Section title="HSI">
          <Row label="HDG BUG knob" desc="Scroll to move the heading bug" />
          <Row label="HEADING knob" desc="Scroll to set aircraft heading" />
        </Section>

        <Section title="CDI 1 / CDI 2">
          <Row label="OBS knob"    desc="Scroll to set the selected course" />
          <Row label="Station buttons" desc="Click to tune that radio to the station" />
        </Section>

        <Section title="ADF">
          <Row label="CARD knob"    desc="Scroll to rotate the compass card" />
          <Row label="Beacon buttons" desc="Click to tune the ADF to that NDB" />
        </Section>

        <button style={S.close} onClick={onClose}>CLOSE</button>
      </div>
    </div>
  );
}
