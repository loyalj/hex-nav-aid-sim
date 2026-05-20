import { useEffect, useRef } from 'react';

interface KnobProps {
  label:   string;
  value:   number;
  format?: (v: number) => string;
  onDelta: (delta: number) => void;
  size?:   number;
  color?:  string;
}

export default function Knob({ label, value, format, onDelta, size = 44, color = '#a0c0ff' }: KnobProps) {
  const display    = format ? format(value) : String(Math.round(value));
  const elRef      = useRef<HTMLDivElement>(null);
  const onDeltaRef = useRef(onDelta);
  onDeltaRef.current = onDelta;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onDeltaRef.current(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []); // listener added once; latest onDelta always reachable via ref

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
      <div
        ref={elRef}
        style={{
          width: size, height: size,
          borderRadius: '50%',
          background: 'var(--knob-bg)',
          border: `2px solid ${color}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'ns-resize',
          userSelect: 'none',
          boxShadow: `0 0 6px ${color}40`,
        }}
      >
        <span style={{ fontFamily: "'Share Tech Mono', monospace", fontSize: 10, color }}>
          {display}
        </span>
      </div>
      <span style={{
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 10, color: 'var(--knob-label)',
        letterSpacing: 1, textTransform: 'uppercase',
      }}>
        {label}
      </span>
    </div>
  );
}
