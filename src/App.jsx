import React, { Suspense, lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Login, Register, Forgot } from './auth/AuthPages'
import { PageView, PageIndex } from './auth/PageView'
import { RequireAuth, Splash } from './auth/Guards'

// Three apps in one PWA: customer (default), partner (providers & riders), admin console. Each is a separate lazy chunk.
const CustomerApp = lazy(() => import('./customer/CustomerApp'))
const PartnerApp = lazy(() => import('./partner/PartnerApp'))
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/page" element={<PageIndex />} />
        <Route path="/page/:slug" element={<PageView />} />
        <Route path="/admin/*" element={<RequireAuth role="admin"><AdminApp /></RequireAuth>} />
        <Route path="/partner/*" element={<RequireAuth><PartnerApp /></RequireAuth>} />
        <Route path="/*" element={<CustomerApp />} />
      </Routes>
    </Suspense>
  )
}
