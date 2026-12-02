import { useEffect, useState } from 'react'

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id) }, [ms])
  return now
}

export function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

export function useInstall() {
  const [evt, setEvt] = useState(typeof window !== 'undefined' ? window.__bip || null : null)
  const [installed, setInstalled] = useState(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
  useEffect(() => {
    const on = (e) => { e.preventDefault(); window.__bip = e; setEvt(e) }
    const done = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', on); window.addEventListener('appinstalled', done)
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done) }
  }, [])
  const prompt = async () => {
    if (!evt) return false
    evt.prompt(); await evt.userChoice
    window.__bip = null; setEvt(null)
    return true
  }
  return { canInstall: !!evt && !installed, installed, prompt }
}

// Debounced value
export function useDebounced(v, ms = 300) {
  const [d, setD] = useState(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}
