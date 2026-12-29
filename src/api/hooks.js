import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './client'
import { getSocket } from './socket'

// const { data, loading, error, reload, setData } = useApi('/providers', { cat: 'laundry' }, { deps: [..] , skip: false })
export function useApi(path, params, { deps = [], skip = false } = {}) {
  const [state, setState] = useState({ data: null, loading: !skip, error: null })
  const key = JSON.stringify([path, params, ...deps])
  const n = useRef(0)
  const load = useCallback(() => {
    if (skip || !path) return Promise.resolve()
    const id = ++n.current
    setState((s) => ({ ...s, loading: true, error: null }))
    return api.get(path, params).then(
      (data) => { if (id === n.current) setState({ data, loading: false, error: null }) },
      (error) => { if (id === n.current) setState((s) => ({ ...s, loading: false, error })) }
    )
  }, [key, skip]) // eslint-disable-line react-hooks/exhaustive-deps
  const loadedAt = useRef(0)
  useEffect(() => { loadedAt.current = Date.now(); load() }, [load])
  // refresh quietly when the person comes back to the app, so prices, shops and orders are not stale
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > 30_000) { loadedAt.current = Date.now(); load() } }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', back)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back) }
  }, [load])
  const setData = useCallback((fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })), [])
  return { ...state, reload: load, setData }
}

// Subscribe to a socket event for the lifetime of a component.
export function useSocketEvent(event, handler) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const s = getSocket()
    const fn = (...a) => ref.current(...a)
    s.on(event, fn)
    return () => s.off(event, fn)
  }, [event])
}

// Join a socket room via an emit (e.g. 'order:join') while mounted.
export function useSocketRoom(joinEvent, leaveEvent, payload) {
  useEffect(() => {
    if (!payload) return
    const s = getSocket()
    const join = () => s.emit(joinEvent, payload)
    join(); s.on('connect', join)
    return () => { s.off('connect', join); s.emit(leaveEvent, payload) }
  }, [joinEvent, leaveEvent, JSON.stringify(payload)]) // eslint-disable-line react-hooks/exhaustive-deps
}
