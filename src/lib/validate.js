// One place that turns a bad field red and says why, for every form in the app (customer, partner and admin).
const LABELS = {
  phone: /phone|m-?pesa number/i, password: /password/i, email: /e-?mail/i, name: /name/i, code: /code/i, amount: /amount|kes/i, price: /price/i,
  businessName: /business name|shop name/i, title: /title/i, text: /text|caption|say|comment/i, reason: /reason|wrong/i, areaId: /area/i, message: /message/i,
  dropoff: /deliver|drop/i, pickup: /pick|collect/i, mpesaCode: /m-?pesa (code|transaction)/i, spent: /paid|spent/i,
}
const FIELDS = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea'
const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
const textFor = (el) => [el.name, el.id, el.getAttribute('aria-label'), el.placeholder, el.labels?.[0]?.textContent, el.closest('.field, label')?.querySelector('label, span')?.textContent].filter(Boolean).join(' ')

export function clearField(el) {
  el.classList.remove('invalid', 'shake')
  el.removeAttribute('aria-invalid')
  const m = el.nextElementSibling
  if (m?.classList.contains('field-err') && m.dataset.auto) m.remove()
}
export function markField(el, message) {
  clearField(el)
  el.classList.add('invalid', 'shake')
  el.setAttribute('aria-invalid', 'true')
  if (message) {
    const s = document.createElement('span')
    s.className = 'field-err'; s.dataset.auto = '1'; s.setAttribute('role', 'alert'); s.textContent = message
    el.insertAdjacentElement('afterend', s)
  }
}

export function markFields(fields) {
  const els = [...document.querySelectorAll(FIELDS)].filter(visible)
  // fields inside an open sheet/dialog take priority over the page behind it
  const dialog = [...document.querySelectorAll('[role=dialog]')].pop()
  const pool = dialog ? els.filter((e) => dialog.contains(e)) : els
  let first = null
  for (const [key, msg] of Object.entries(fields || {})) {
    if (typeof msg !== 'string') continue
    const k = key.split('.').pop()
    const el = pool.find((e) => e.name === k || e.id === k) || pool.find((e) => (LABELS[k] || new RegExp(k.replace(/([A-Z])/g, ' ?$1').replace(/[^\w ?]/g, ''), 'i')).test(textFor(e)))
    if (el) { markField(el, msg); first ||= el }
  }
  first?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  return !!first
}

function problem(el) {
  const v = el.value.trim()
  if (el.required && !v) return 'This is required'
  if (!v) return ''
  if ((el.type === 'tel' || el.inputMode === 'tel') && !/^(\+?254|0)?[17]\d{8}$/.test(v.replace(/[\s-]/g, ''))) return 'Enter a valid phone number, e.g. 0712 345 678'
  if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Enter a valid email address'
  if (el.type === 'number') {
    if (el.min !== '' && Number(v) < Number(el.min)) return `Must be at least ${el.min}`
    if (el.max !== '' && Number(v) > Number(el.max)) return `Must be at most ${el.max}`
  }
  if (el.minLength > 0 && v.length < el.minLength) return `At least ${el.minLength} characters`
  if (el.type === 'password' && el.autocomplete === 'new-password' && v.length < 8) return 'At least 8 characters'
  if (!el.checkValidity()) return el.validationMessage
  return ''
}

export function startValidation() {
  document.addEventListener('focusout', (e) => { const el = e.target; if (el.matches?.(FIELDS)) { const p = problem(el); if (p) markField(el, p); else clearField(el) } })
  document.addEventListener('input', (e) => { const el = e.target; if (el.classList?.contains('invalid') && !problem(el)) clearField(el) })
  // native <form> submit with a missing/bad field
  document.addEventListener('invalid', (e) => { const el = e.target; if (el.matches?.(FIELDS)) { e.preventDefault(); markField(el, problem(el) || el.validationMessage) } else el.closest?.('label')?.classList.add('invalid') }, true)
  // server said which fields are wrong
  window.addEventListener('apifields', (e) => setTimeout(() => markFields(e.detail), 30))
}
