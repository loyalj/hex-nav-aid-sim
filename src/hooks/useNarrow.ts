import { useState, useEffect } from 'react';

export const NARROW_BREAKPOINT = 900;

export function useNarrow() {
  const [narrow, setNarrow] = useState(window.innerWidth < NARROW_BREAKPOINT);
  useEffect(() => {
    const handler = () => setNarrow(window.innerWidth < NARROW_BREAKPOINT);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);
  return narrow;
}
