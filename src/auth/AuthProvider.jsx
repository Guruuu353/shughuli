import { signInWithPasskey } from '../lib/passkey'
import { disablePush, syncPush } from '../lib/push'
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, token, setUnauthorizedHandler } from '../api/client'
import { resetSocket, getSocket } from '../api/socket'
import { useSocketEvent } from '../api/hooks'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

// Public config (app name, pricing, flags, support contacts) loaded once.
const CfgCtx = createContext(null)
export const useConfig = () => useContext(CfgCtx)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(!token.get())
  const [config, setConfig] = useState(null)
  const [notifs, setNotifs] = useState({ items: [], unread: 0 })

  const signOut = useCallback(() => { disablePush().catch(() => {}); token.set(null); setUser(null); resetSocket(); setNotifs({ items: [], unread: 0 }) }, [])
  const adopt = useCallback((res) => { token.set(res.token); resetSocket(); setUser(res.user); return res.user }, [])

  useEffect(() => {
    setUnauthorizedHandler(signOut)
    api.get('/config').then(setConfig).catch(() => {})
    if (token.get()) api.get('/me').then(setUser).catch(() => token.set(null)).finally(() => setReady(true))
  }, [signOut])

  const loadNotifs = useCallback(() => api.get('/me/notifications').then(setNotifs).catch(() => {}), [])
  useEffect(() => { if (user) { loadNotifs(); getSocket(); syncPush() } }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useSocketEvent('notification', (n) => setNotifs((s) => ({ items: [n, ...s.items].slice(0, 50), unread: s.unread + 1 })))

  const value = useMemo(() => ({
    user, ready, notifs,
    isAuthed: !!user,
    hasRole: (r) => !!user?.roles?.includes(r),
    login: (phone, password) => api.post('/auth/login', { phone, password }).then(adopt),
    register: (body) => api.post('/auth/register', body).then(adopt),
    otpLogin: (phone, code) => api.post('/auth/otp/verify', { phone, code }).then(adopt),
    passkeyLogin: () => signInWithPasskey().then(adopt),
    signOut,
    refresh: () => api.get('/me').then(setUser),
    patchUser: (p) => api.patch('/me', p).then(setUser),
    markNotifsRead: () => api.post('/me/notifications/read', {}).then(() => setNotifs((s) => ({ ...s, unread: 0 }))),
    reloadNotifs: loadNotifs,
  }), [user, ready, notifs, adopt, signOut, loadNotifs])

  return <CfgCtx.Provider value={config}><Ctx.Provider value={value}>{children}</Ctx.Provider></CfgCtx.Provider>
}
