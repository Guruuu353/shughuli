import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import App from './App'
import { StoreProvider } from './lib/store'
import { AuthProvider } from './auth/AuthProvider'

// Capture the install prompt early so the "Install app" button works from any screen.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bip = e })
registerSW({ immediate: true })

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <StoreProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StoreProvider>
  </AuthProvider>
)
