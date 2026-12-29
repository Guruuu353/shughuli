// Light, dark, or follow the phone. Stored per device.
import { useEffect, useState } from 'react'

const KEY = 'shughuli.theme'
const mq = () => window.matchMedia('(prefers-color-scheme: dark)')
export const getTheme = () => { try { return localStorage.getItem(KEY) || 'auto' } catch { return 'auto' } }
function apply(mode) {
  const dark = mode === 'dark' || (mode === 'auto' && mq().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0E1512' : '#0B6B4B')
}
export function setTheme(mode) {
  try { localStorage.setItem(KEY, mode) } catch { /* private mode */ }
  apply(mode)
  window.dispatchEvent(new Event('themechange'))
}
export function startTheme() { apply(getTheme()); mq().addEventListener?.('change', () => apply(getTheme())) }
export function useTheme() {
  const [mode, setMode] = useState(getTheme)
  useEffect(() => { const f = () => setMode(getTheme()); window.addEventListener('themechange', f); return () => window.removeEventListener('themechange', f) }, [])
  return [mode, setTheme]
}
