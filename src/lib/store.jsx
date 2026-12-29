import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { DICT } from './i18n'
import { APP } from '../config/app'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../api/client'

// UI preferences only (language, area, favourites, local follows, toasts, geolocation). Everything else comes from the API.
const Ctx = createContext(null)
const KEY = 'shughuli.ui.v3'
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private mode */ } }

// shared catalog (categories/areas) cached across mounts
let catalogP = null
export const loadCatalog = () => (catalogP ||= Promise.all([api.get('/categories'), api.get('/areas')]).then(([categories, areas]) => ({ categories, areas })).catch((e) => { catalogP = null; throw e }))

export function StoreProvider({ children }) {
  const auth = useAuth()
  const [prefs, setPrefs] = useState(() => ({ lang: 'en', areaId: 'cbd', favs: {}, follows: {}, welcomed: false, locAsked: false, ...read() }))
  const [catalog, setCatalog] = useState({ categories: null, areas: null, error: null })
  const [gps, setGps] = useState(null) // {lat,lng,at}
  const [toasts, setToasts] = useState([])
  const uid = auth?.user?.id || 'guest'

  useEffect(() => { write(prefs) }, [prefs])
  useEffect(() => {
    let at = 0
    const load = () => { at = Date.now(); loadCatalog().then((c) => setCatalog({ ...c, error: null })).catch((e) => setCatalog((s) => ({ ...s, error: e }))) }
    load()
    // new errand types and areas added by the office appear without reloading the app
    const again = () => { if (document.visibilityState === 'visible' && Date.now() - at > 120_000) { catalogP = null; load() } }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [])
  // adopt the account language after sign-in
  useEffect(() => { if (auth?.user?.lang && auth.user.lang !== prefs.lang) setPrefs((p) => ({ ...p, lang: auth.user.lang })) }, [auth?.user?.id]) // eslint-disable-line

  const set = useCallback((patch) => setPrefs((p) => ({ ...p, ...patch })), [])
  const toast = useCallback((msg, kind = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t.slice(-3), { id, msg, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const area = useMemo(() => {
    const a = catalog.areas?.find((x) => x.id === prefs.areaId) || catalog.areas?.[0]
    return a ? { id: a.id, name: a.name, zone: a.zone, lat: a.lat, lng: a.lng } : { id: 'cbd', name: 'Nakuru CBD', lat: APP.center.lat, lng: APP.center.lng }
  }, [catalog.areas, prefs.areaId])
  // where the user is: live GPS if they allowed it this session, else the area centre
  const here = useMemo(() => (gps ? { lat: gps.lat, lng: gps.lng, name: 'My location', source: 'gps' } : { lat: area.lat, lng: area.lng, name: area.name, source: 'area' }), [gps, area])

  // silent = a background fix (e.g. the once-a-minute report): it must not override an area the person picked
  const locMode = useRef(prefs.locMode)
  locMode.current = prefs.locMode
  const locate = useCallback(({ silent = false } = {}) => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not supported on this device.'))
    navigator.geolocation.getCurrentPosition(
      (p) => { const g = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() }; if (!silent) { locMode.current = 'gps'; setPrefs((x) => (x.locMode === 'gps' ? x : { ...x, locMode: 'gps' })) }
        if (!silent || locMode.current !== 'area') setGps(g)
        resolve(g) },
      () => reject(new Error('Could not get your location. Allow location access or choose an area.')),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 })
  }), [])

  const favs = prefs.favs[uid] || []
  const follows = prefs.follows[uid] || []
  const value = useMemo(() => ({
    prefs, set, lang: prefs.lang, toast, toasts, catalog, area, gps, here, locate, setGps,
    t: (k) => DICT[prefs.lang]?.[k] || DICT.en[k] || k,
    setLang: (lang) => { setPrefs((p) => ({ ...p, lang })); if (auth?.user) auth.patchUser({ lang }).catch(() => {}) },
    setArea: (id) => { locMode.current = 'area'; setGps(null); setPrefs((p) => ({ ...p, areaId: id, locMode: 'area' })) },
    favs, toggleFav: (id) => setPrefs((p) => { const cur = p.favs[uid] || []; return { ...p, favs: { ...p.favs, [uid]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] } } }),
    follows, setFollow: (id, on) => setPrefs((p) => { const cur = (p.follows[uid] || []).filter((x) => x !== id); return { ...p, follows: { ...p.follows, [uid]: on ? [...cur, id] : cur } } }),
    catName: (c) => (c ? (prefs.lang === 'sw' && c.nameSw ? c.nameSw : c.name) : ''),
    cat: (id) => catalog.categories?.find((c) => c.id === id),
  }), [prefs, toasts, catalog, area, gps, here, auth?.user?.id, locate, set, toast]) // eslint-disable-line

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export const useStore = () => useContext(Ctx)
