import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// StrictMode intentionally omitted — it double-invokes effects which breaks
// the imperative Three.js scene setup (two canvases, orphaned event listeners).
createRoot(document.getElementById('root')!).render(<App />)
