// Fingerprint / face unlock through the phone's own secure screen lock (WebAuthn passkeys).
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { api } from '../api/client'

const KEY = 'shughuli.passkey'
const get = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const put = (v) => { try { v == null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, v) } catch { /* private mode */ } }

export const passkeySupported = async () => browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable().catch(() => false))
export const passkeyOnThisDevice = () => get() === 'on'
export const passkeyDismissed = () => get() === 'no'
export const dismissPasskey = () => put('no')

const friendly = (e) => (e?.name === 'NotAllowedError' ? new Error('Fingerprint was cancelled or timed out.') : e?.name === 'InvalidStateError' ? new Error('Fingerprint sign-in is already set up on this phone.') : e)

export async function enablePasskey() {
  const { options, challengeId } = await api.post('/auth/passkeys/register/options', {})
  let response
  try { response = await startRegistration({ optionsJSON: options }) } catch (e) { if (e?.name === 'InvalidStateError') put('on'); throw friendly(e) }
  await api.post('/auth/passkeys/register/verify', { challengeId, response, deviceName: /iphone|ipad/i.test(navigator.userAgent) ? 'iPhone / iPad' : /android/i.test(navigator.userAgent) ? 'Android phone' : 'This computer' })
  put('on')
}
export async function signInWithPasskey() {
  const { options, challengeId } = await api.post('/auth/passkeys/login/options', {})
  let response
  try { response = await startAuthentication({ optionsJSON: options }) } catch (e) { throw friendly(e) }
  const res = await api.post('/auth/passkeys/login/verify', { challengeId, response })
  put('on')
  return res
}
export const forgetPasskeyHere = () => put(null)
