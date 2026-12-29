import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import { startTheme } from './lib/theme'
import { startValidation } from './lib/validate'
import App from './App'
import { StoreProvider } from './lib/store'
import { AuthProvider } from './auth/AuthProvider'

// Capture the install prompt early so the "Install app" button works from any screen.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bip = e })
registerSW({ immediate: true })
startTheme()
startValidation()

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <StoreProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StoreProvider>
  </AuthProvider>
)
