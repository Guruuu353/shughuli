import React from 'react'
import { useTheme } from '../lib/theme'

const NEXT = { auto: 'light', light: 'dark', dark: 'auto' }
const ICON = { auto: '🌗', light: '☀️', dark: '🌙' }
const NAME = { auto: 'follows your phone', light: 'light', dark: 'dark' }

export default function ThemeButton({ className = 'themebtn' }) {
  const [mode, setMode] = useTheme()
  return <button type="button" className={className} onClick={() => setMode(NEXT[mode])} aria-label={`Theme: ${NAME[mode]}. Tap to change.`} title={`Theme: ${NAME[mode]}`}>{ICON[mode]}</button>
}
