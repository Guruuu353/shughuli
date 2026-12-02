import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'

export const Splash = () => <div className="splash"><div className="spinner" /></div>

// <RequireAuth role="admin"> … </RequireAuth>   -> redirects to /login?next=… when signed out, shows a message when the role is missing
export function RequireAuth({ role, children }) {
  const { user, ready, hasRole } = useAuth()
  const loc = useLocation()
  if (!ready) return <Splash />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (role && !hasRole(role)) return (
    <div className="page center"><h1 className="h1">No access</h1><p className="muted">This area needs the “{role}” role. {role !== 'admin' && 'You can apply from the Partner section.'}</p><a className="btn" href="/">Back to the app</a></div>
  )
  return children
}
