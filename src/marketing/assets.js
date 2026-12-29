import QRCode from 'qrcode'

// Printable / shareable marketing assets, built as SVG strings (sizes in design px) and rasterised client-side.
export const FORMATS = {
  poster: { label: 'A4 poster', w: 1240, h: 1754, mm: [210, 297], kind: 'portrait' },
  flyer: { label: 'A5 flyer', w: 874, h: 1240, mm: [148, 210], kind: 'portrait' },
  card: { label: 'Business card 90x55 mm', w: 1063, h: 650, mm: [90, 55], kind: 'card' },
  sticker: { label: 'Square sticker 100 mm + QR', w: 1181, h: 1181, mm: [100, 100], kind: 'sticker' },
  status: { label: 'WhatsApp status 1080x1920', w: 1080, h: 1920, mm: null, kind: 'portrait' },
  social: { label: 'Social square 1080x1080', w: 1080, h: 1080, mm: null, kind: 'square' },
  tent: { label: 'Counter tent card (A4, fold in half)', w: 1240, h: 1754, mm: [210, 297], kind: 'tent' },
  catalogue: { label: 'A4 price list with photos', w: 1240, h: 1754, mm: [210, 297], kind: 'portrait' },
  banner: { label: 'App banner 1200x600', w: 1200, h: 600, mm: null, kind: 'banner' },
}
// Headline ideas by kind of business, so a salon is not offered grocery wording.
export const IDEAS = {
  groceries: ['Fresh groceries to your door', 'Market day without the trip'], fastfood: ['Hot food, fast to you', 'Lunch is on the way'], pharmacy: ['Your medicine, delivered', 'Pharmacy runs without queues'],
  gas: ['Gas finished? We bring it', 'Refill delivered today'], water: ['Clean water, delivered', 'Never run dry'], laundry: ['We wash, you relax', 'Laundry picked up and returned'],
  salon: ['Book your new look', 'Look sharp this week'], mechanic: ['Car trouble? We come to you', 'Service without the stress'], printing: ['Print today, delivered', 'Cards, flyers and banners'],
  butchery: ['Fresh cuts delivered', 'Nyama for the weekend'], hardware: ['Build without leaving site', 'Hardware delivered to site'], petrol: ['Fuel when you are stuck', 'Fuel run, sorted'],
  moving: ['Moving house? Sorted', 'Pickups and canters on call'], cleaning: ['A spotless home, booked in minutes', 'Cleaners you can trust'],
  default: ['Order from us on Shughuli', 'New in stock this week', 'Weekend offer, do not miss'],
}
export const ideasFor = (categories = []) => [...new Set([...categories.flatMap((c) => IDEAS[c] || []), ...IDEAS.default])].slice(0, 6)
// Brand-safe presets (Shughuli green #0B6B4B, amber #F5A524)
export const PRESETS = {
  green: { label: 'Shughuli green', bg: '#0B6B4B', fg: '#FFFFFF', accent: '#F5A524', panel: '#FFFFFF', panelFg: '#0B3D2C', qr: '#0B3D2C' },
  amber: { label: 'Sunny amber', bg: '#F5A524', fg: '#2A1B00', accent: '#0B6B4B', panel: '#FFFFFF', panelFg: '#2A1B00', qr: '#0B3D2C' },
  cream: { label: 'Clean white', bg: '#FFFBF2', fg: '#0B3D2C', accent: '#0B6B4B', panel: '#FFFFFF', panelFg: '#0B3D2C', qr: '#0B3D2C' },
  dark: { label: 'Night green', bg: '#06241A', fg: '#FFFFFF', accent: '#F5A524', panel: '#FFFFFF', panelFg: '#06241A', qr: '#06241A' },
}
Object.assign(PRESETS, {
  berry: { label: 'Berry', bg: '#5B1647', fg: '#FFFFFF', accent: '#FF9EC4', panel: '#FFFFFF', panelFg: '#4A1039', qr: '#4A1039' },
  ocean: { label: 'Ocean blue', bg: '#0B3A75', fg: '#FFFFFF', accent: '#5FE0D0', panel: '#FFFFFF', panelFg: '#08294F', qr: '#08294F' },
  red: { label: 'Hot red', bg: '#B3211B', fg: '#FFFFFF', accent: '#FFD34D', panel: '#FFFFFF', panelFg: '#6E0F0B', qr: '#4A0A07' },
  charcoal: { label: 'Charcoal and gold', bg: '#1B1B1D', fg: '#F7F1E3', accent: '#D9B45B', panel: '#FFFFFF', panelFg: '#1B1B1D', qr: '#1B1B1D' },
})
// A style changes the shapes and type; the colours above stay a separate choice.
export const STYLES = {
  classic: { label: 'Classic' },
  bold: { label: 'Bold', font: "'Arial Black', Impact, Helvetica, sans-serif", upper: true },
  elegant: { label: 'Elegant', font: "Georgia, 'Times New Roman', serif" },
  fresh: { label: 'Fresh' },
  market: { label: 'Market day' },
  photo: { label: 'Big photo' },
}
function decorate(style, p, W, H, c) {
  const s = Math.min(W, H)
  if (style === 'bold') return `<path d="M${W * 0.62} 0H${W}V${H * 0.42}Z" fill="${p.accent}" fill-opacity=".9"/><path d="M0 ${H * 0.86}L${W} ${H * 0.72}V${H * 0.78}L0 ${H * 0.92}Z" fill="${p.accent}" fill-opacity=".35"/>`
  if (style === 'elegant') return `<rect x="${s * 0.02}" y="${s * 0.02}" width="${W - s * 0.04}" height="${H - s * 0.04}" fill="none" stroke="${p.accent}" stroke-width="${s * 0.005}"/><rect x="${s * 0.032}" y="${s * 0.032}" width="${W - s * 0.064}" height="${H - s * 0.064}" fill="none" stroke="${p.accent}" stroke-width="${s * 0.0018}"/>`
  if (style === 'fresh') return `<defs><linearGradient id="fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#fr)"/><circle cx="${W}" cy="0" r="${s * 0.42}" fill="${p.accent}" fill-opacity=".28"/><circle cx="0" cy="${H}" r="${s * 0.34}" fill="${p.accent}" fill-opacity=".22"/><circle cx="${W * 0.86}" cy="${H * 0.58}" r="${s * 0.09}" fill="${p.fg}" fill-opacity=".08"/>`
  if (style === 'market') {
    const n = Math.max(8, Math.round(W / (s * 0.085))), w = W / n, h = s * 0.035
    return Array.from({ length: n }, (_, i) => `<path d="M${i * w} 0h${w}v${h}a${w / 2} ${w / 3} 0 0 1 ${-w} 0z" fill="${i % 2 ? '#fff' : p.accent}"/>`).join('') + `<rect y="${H - h / 2}" width="${W}" height="${h / 2}" fill="${p.accent}"/>`
  }
  if (style === 'photo') {
    const img = (c.items || []).find((i) => i.img)?.img
    if (!img) return ''
    return `<image href="${img}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="${p.bg}" fill-opacity=".74"/>`
  }
  return ''
}

export const T = {
  en: { tagline: "Nakuru's errands, sorted", steps: ['Choose errand', 'Pay', 'Track'], scan: 'Scan to order', call: 'Call / WhatsApp', services: ['Laundry', 'Groceries', 'Gas & water', 'Hardware', 'Pharmacy', 'Parcels', 'Movers', 'Cleaning & fundis'], shopHead: 'Order from us on Shughuli', shopSub: 'Delivered to your door in Nakuru', topItems: 'Popular with customers', howTo: 'How it works', orderVia: 'Order via Shughuli', appHead: "Nakuru's errands, sorted", appSub: 'Laundry, shopping, gas, fundis and more, delivered by riders you can track.' },
  sw: { tagline: 'Shughuli za Nakuru, zimeisha', steps: ['Chagua shughuli', 'Lipa', 'Fuatilia'], scan: 'Skani kuagiza', call: 'Piga / WhatsApp', services: ['Ufuaji nguo', 'Mboga na vyakula', 'Gesi na maji', 'Vifaa vya ujenzi', 'Dawa', 'Vifurushi', 'Usafirishaji', 'Usafi na mafundi'], shopHead: 'Agiza kwetu kupitia Shughuli', shopSub: 'Tunaleta mpaka mlangoni kwako Nakuru', topItems: 'Zinazopendwa zaidi', howTo: 'Jinsi inavyofanya kazi', orderVia: 'Agiza kupitia Shughuli', appHead: 'Shughuli za Nakuru, zimeisha', appSub: 'Ufuaji, ununuzi, gesi, mafundi na zaidi, kwa wasafirishaji unaoweza kufuatilia.' },
}
export const defaults = (mode, lang, { name = 'Shughuli', phone = '', url = '' } = {}) => ({
  headline: mode === 'shop' ? T[lang].shopHead : T[lang].appHead, subline: mode === 'shop' ? T[lang].shopSub : T[lang].appSub, phone, url, preset: 'green', lang,
})

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
export function wrap(text, max) {
  const out = []; let line = ''
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + w).trim().length > max && line) { out.push(line); line = w } else line = (line + ' ' + w).trim()
  }
  if (line) out.push(line)
  return out
}
const lines = (arr, x, y, size, lh, attrs = '') => arr.map((l, i) => `<text x="${x}" y="${y + i * lh}" font-size="${size}" ${attrs}>${esc(l)}</text>`).join('')
export const shortUrl = (u) => { const t = String(u || '').replace(/^https?:\/\//, ''); return t.length > 34 ? t.slice(0, 31) + '…' : t }
const kes = (n) => 'KES ' + Number(n).toLocaleString('en-KE')

export async function qrDataUrl(text, dark = '#0B3D2C') {
  return QRCode.toDataURL(text, { margin: 1, width: 600, errorCorrectionLevel: 'M', color: { dark, light: '#FFFFFF' } })
}
// Fetch an image and return a data URL so it survives SVG->canvas rendering. Returns null when it cannot be read.
export async function toDataUrl(src) {
  if (!src) return null
  try {
    const r = await fetch(src, { mode: 'cors' }); if (!r.ok) return null
    const b = await r.blob()
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b) })
  } catch { return null }
}

function brandMark(c, x, y, s, p) {
  if (c.logo) return `<clipPath id="lg"><circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s / 2}"/></clipPath><circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s / 2}" fill="#fff"/><image href="${c.logo}" x="${x}" y="${y}" width="${s}" height="${s}" preserveAspectRatio="xMidYMid slice" clip-path="url(#lg)"/>`
  return `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s / 2}" fill="${p.accent}"/><text x="${x + s / 2}" y="${y + s * 0.68}" font-size="${s * 0.58}" font-weight="800" text-anchor="middle" fill="${p.bg === '#F5A524' ? '#fff' : p.bg}">${esc((c.name || 'S')[0].toUpperCase())}</text>`
}
const qrBox = (c, x, y, s, p) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.07}" fill="#fff"/>${c.qr ? `<image href="${c.qr}" x="${x + s * 0.06}" y="${y + s * 0.06}" width="${s * 0.88}" height="${s * 0.88}"/>` : ''}`

// Product cards with photo, name and price. Fills as many of the items as fit inside maxH.
function grid(items, p, x, y, w, maxH, cols, u, key) {
  const gap = 18 * u, cw = (w - gap * (cols - 1)) / cols, text = 96 * u
  const rowsWanted = Math.ceil(items.length / cols)
  const rows = Math.max(1, Math.min(rowsWanted, Math.floor((maxH + gap) / (cw * 0.55 + text + gap))))
  if (maxH < 150 * u) return { svg: '', h: 0 }
  const ih = Math.min(cw * 0.78, (maxH - gap * (rows - 1)) / rows - text)
  if (ih < 60 * u) return { svg: '', h: 0 }
  let o = ''
  items.slice(0, rows * cols).forEach((it, i) => {
    const cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ih + text + gap), id = `g${key}${i}`
    o += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ih + text}" rx="${18 * u}" fill="${p.panel}"/><clipPath id="${id}"><rect x="${cx}" y="${cy}" width="${cw}" height="${ih}" rx="${18 * u}"/></clipPath>`
    o += it.img ? `<image href="${it.img}" x="${cx}" y="${cy}" width="${cw}" height="${ih}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`
      : `<rect x="${cx}" y="${cy}" width="${cw}" height="${ih}" rx="${18 * u}" fill="${p.accent}" fill-opacity=".25"/><text x="${cx + cw / 2}" y="${cy + ih / 2 + 28 * u}" font-size="${80 * u}" font-weight="900" text-anchor="middle" fill="${p.panelFg}">${esc(String(it.name || '?')[0].toUpperCase())}</text>`
    const fs = 28 * u
    o += `<text x="${cx + 16 * u}" y="${cy + ih + 38 * u}" font-size="${fs}" font-weight="600" fill="${p.panelFg}">${esc(wrap(it.name, Math.max(8, Math.floor((cw - 32 * u) / (fs * 0.55))))[0])}</text>`
    if (it.price != null && it.price !== '') o += `<text x="${cx + 16 * u}" y="${cy + ih + 76 * u}" font-size="${32 * u}" font-weight="900" fill="${p.panelFg}">${esc(kes(it.price))}</text>`
  })
  return { svg: o, h: rows * (ih + text) + gap * (rows - 1) }
}
function offerBadge(c, p, rightX, y, u) {
  if (!c.offer) return ''
  const txt = wrap(c.offer, 22)[0], w = Math.max(220 * u, txt.length * 22 * u + 60 * u)
  return `<g transform="rotate(-4 ${rightX - w / 2} ${y + 40 * u})"><rect x="${rightX - w}" y="${y}" width="${w}" height="${c.until ? 104 * u : 76 * u}" rx="${20 * u}" fill="${p.accent}"/><text x="${rightX - w / 2}" y="${y + 50 * u}" font-size="${36 * u}" font-weight="900" text-anchor="middle" fill="${p.bg === '#F5A524' ? '#fff' : p.bg}">${esc(txt)}</text>${c.until ? `<text x="${rightX - w / 2}" y="${y + 86 * u}" font-size="${22 * u}" font-weight="700" text-anchor="middle" fill="${p.bg === '#F5A524' ? '#fff' : p.bg}">Until ${esc(c.until)}</text>` : ''}</g>`
}
const hasPhotos = (c) => (c.items || []).some((i) => i.img)

// Body block (services+steps for the app, popular items for a shop) rendered inside a column.
function body(c, p, x, y, w, u, t) {
  let o = ''
  if (c.mode === 'shop' || (c.items || []).length) {
    const items = (c.items || []).slice(0, 5)
    if (!items.length) return { svg: '', h: 0 }
    o += `<text x="${x}" y="${y}" font-size="${30 * u}" font-weight="800" fill="${p.accent}">${esc(t.topItems)}</text>`
    items.forEach((it, i) => {
      const yy = y + 56 * u + i * 54 * u
      o += `<text x="${x}" y="${yy}" font-size="${34 * u}" fill="${p.fg}">${esc(wrap(it.name, 26)[0])}</text><text x="${x + w}" y="${yy}" font-size="${34 * u}" font-weight="800" text-anchor="end" fill="${p.accent}">${it.price != null ? esc(kes(it.price)) : ''}</text><line x1="${x}" x2="${x + w}" y1="${yy + 14 * u}" y2="${yy + 14 * u}" stroke="${p.fg}" stroke-opacity=".18"/>`
    })
    return { svg: o, h: 56 * u + items.length * 54 * u }
  }
  const sv = t.services, colW = w / 2
  sv.forEach((s, i) => { const cx = x + (i % 2) * colW, cy = y + Math.floor(i / 2) * 58 * u
    o += `<circle cx="${cx + 12 * u}" cy="${cy - 10 * u}" r="${9 * u}" fill="${p.accent}"/><text x="${cx + 34 * u}" y="${cy}" font-size="${34 * u}" font-weight="600" fill="${p.fg}">${esc(s)}</text>` })
  const sh = Math.ceil(sv.length / 2) * 58 * u
  const y2 = y + sh + 50 * u
  t.steps.forEach((s, i) => { const cx = x + i * (w / 3)
    o += `<circle cx="${cx + 30 * u}" cy="${y2}" r="${28 * u}" fill="${p.accent}"/><text x="${cx + 30 * u}" y="${y2 + 12 * u}" font-size="${34 * u}" font-weight="800" text-anchor="middle" fill="${p.bg === '#F5A524' ? '#fff' : p.bg}">${i + 1}</text>${lines(wrap(s, 11), cx + 70 * u, y2 - 2 * u, 25 * u, 30 * u, `font-weight="700" fill="${p.fg}"`)}` })
  return { svg: o, h: sh + 100 * u }
}

function footer(c, p, x, y, w, qs, u, t) {
  const tx = x + qs + 56 * u, room = w - qs - 84 * u
  const us = Math.min(30 * u, room / (shortUrl(c.url).length * 0.56))
  return `<rect x="${x}" y="${y}" width="${w}" height="${qs + 56 * u}" rx="${28 * u}" fill="${p.panel}" fill-opacity=".12"/>${qrBox(c, x + 28 * u, y + 28 * u, qs, p)}
  <text x="${tx}" y="${y + 28 * u + qs * 0.3}" font-size="${Math.min(46 * u, room / (t.scan.length * 0.56))}" font-weight="800" fill="${p.accent}">${esc(t.scan)}</text>
  <text x="${tx}" y="${y + 28 * u + qs * 0.52}" font-size="${us}" font-weight="600" fill="${p.fg}">${esc(shortUrl(c.url))}</text>
  ${c.phone ? `<text x="${tx}" y="${y + 28 * u + qs * 0.82}" font-size="${Math.min(46 * u, room / (c.phone.length * 0.62))}" font-weight="800" fill="${p.fg}">${esc(c.phone)}</text>` : ''}`
}

export function renderSvg(fmtId, c) {
  const f = FORMATS[fmtId], p = PRESETS[c.preset] || PRESETS.green, t = T[c.lang] || T.en
  const W = f.w, H = f.h
  const look = STYLES[c.style] || STYLES.classic, title = look.upper ? String(c.headline || '').toUpperCase() : c.headline
  const head = (x, w, y, size, u2) => { const ls = wrap(title, Math.floor(w / (size * (look.upper ? 0.7 : 0.54)))); return { svg: lines(ls, x, y, size, size * 1.1, `font-weight="900" fill="${p.fg}"`), h: ls.length * size * 1.1 } }
  const open = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${look.font || 'Helvetica, Arial, sans-serif'}"><rect width="${W}" height="${H}" fill="${p.bg}"/>${decorate(c.style, p, W, H, c)}`
  let o = open
  if (f.kind === 'portrait' || f.kind === 'tent') {
    const render = (ox, oy, w, h, flip) => {
      const u = w / 1000, m = (f.kind === 'tent' ? 50 : 70) * u, cw = w - 2 * m
      let s = `<g transform="${flip ? `rotate(180 ${ox + w / 2} ${oy + h / 2})` : ''}">`
      s += brandMark(c, ox + m, oy + m, 96 * u, p) + `<text x="${ox + m + 120 * u}" y="${oy + m + 62 * u}" font-size="${44 * u}" font-weight="800" fill="${p.fg}">${esc(c.name)}</text>`
      const tent = f.kind === 'tent', hs = tent ? 74 * u : 96 * u, hy = oy + m + (tent ? 170 : 200) * u + (c.offer ? 100 * u : 0), hd = head(ox + m, cw, hy, hs)
      s += hd.svg
      let y = hy + hd.h - hs * 0.4
      if (c.subline && !tent) { const sl = wrap(c.subline, Math.floor(cw / (17 * u))); s += lines(sl, ox + m, y + 20 * u, 32 * u, 44 * u, `fill="${p.fg}" fill-opacity=".9"`); y += sl.length * 44 * u + 50 * u }
      const qs = (tent ? 190 : 230) * u
      if (f.kind !== 'tent') {
        const room = h - m - qs - 56 * u - (y + 30 * u - oy) - 30 * u
        if (c.items?.length && (fmtId === 'catalogue' || hasPhotos(c))) s += grid(c.items, p, ox + m, y + 30 * u, cw, room, fmtId === 'catalogue' && c.items.length > 4 ? 3 : 2, u, fmtId).svg
        else s += body(c, p, ox + m, y + 30 * u, cw, u, t).svg
      }
      s += offerBadge(c, p, ox + w - m, oy + m + 112 * u, u)
      s += footer(c, p, ox + m, oy + h - m - qs - 56 * u, cw, qs, u, t)
      return s + '</g>'
    }
    if (f.kind === 'tent') { o += render(0, 0, W, H / 2, true) + render(0, H / 2, W, H / 2, false) + `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="${p.fg}" stroke-opacity=".5" stroke-dasharray="12 10"/><text x="${W / 2}" y="${H / 2 - 8}" font-size="22" text-anchor="middle" fill="${p.fg}" fill-opacity=".7">fold here</text>` }
    else o += render(0, 0, W, H, false)
  } else if (f.kind === 'square' || f.kind === 'sticker') {
    const u = W / 1000, m = 60 * u, cw = W - 2 * m
    if (f.kind === 'sticker') {
      o += `<rect x="${12 * u}" y="${12 * u}" width="${W - 24 * u}" height="${H - 24 * u}" rx="${60 * u}" fill="none" stroke="${p.accent}" stroke-width="${10 * u}"/>`
      o += `<text x="${W / 2}" y="${150 * u}" font-size="${74 * u}" font-weight="900" text-anchor="middle" fill="${p.fg}">${esc(wrap(t.orderVia, 22)[0])}</text>`
      const qs = 560 * u; o += qrBox(c, (W - qs) / 2, 200 * u, qs, p)
      o += `<text x="${W / 2}" y="${850 * u}" font-size="${48 * u}" font-weight="800" text-anchor="middle" fill="${p.accent}">${esc(c.mode === 'shop' ? c.name : t.scan)}</text>`
      o += `<text x="${W / 2}" y="${910 * u}" font-size="${34 * u}" text-anchor="middle" fill="${p.fg}">${esc(shortUrl(c.url))}</text>`
      if (c.phone) o += `<text x="${W / 2}" y="${965 * u}" font-size="${38 * u}" font-weight="800" text-anchor="middle" fill="${p.fg}">${esc(c.phone)}</text>`
    } else {
      o += brandMark(c, m, m, 100 * u, p) + `<text x="${m + 124 * u}" y="${m + 66 * u}" font-size="${46 * u}" font-weight="800" fill="${p.fg}">${esc(c.name)}</text>`
      const hd = head(m, cw, m + 220 * u, (c.items?.length ? 72 : 96) * u); o += hd.svg
      let y = m + 220 * u + hd.h + 10 * u
      if (c.subline) { const sl = wrap(c.subline, 44); o += lines(sl, m, y, 34 * u, 46 * u, `fill="${p.fg}" fill-opacity=".9"`); y += sl.length * 46 * u }
      const qs = (c.items?.length ? 180 : 270) * u
      if (c.items?.length) o += grid(c.items.slice(0, 3), p, m, y, cw, H - m - qs - 56 * u - y - 24 * u, Math.min(3, c.items.length), u, fmtId).svg
      o += footer(c, p, m, H - m - qs - 56 * u, cw, qs, u, t) + offerBadge(c, p, W - m, m, u)
    }
  } else if (f.kind === 'banner') {
    const u = W / 1200, m = 48 * u, shots = (c.items || []).filter((i) => i.img).slice(0, 2), tw = shots.length ? 600 * u : W - 2 * m
    o += brandMark(c, m, m, 80 * u, p) + `<text x="${m + 100 * u}" y="${m + 54 * u}" font-size="${36 * u}" font-weight="800" fill="${p.fg}">${esc(c.name)}</text>`
    const ls = wrap(c.headline, Math.floor(tw / (34 * u))).slice(0, 3); o += lines(ls, m, 230 * u, 64 * u, 70 * u, `font-weight="900" fill="${p.fg}"`)
    if (c.subline) o += lines(wrap(c.subline, Math.floor(tw / (15 * u))).slice(0, 2), m, 230 * u + ls.length * 70 * u, 28 * u, 36 * u, `fill="${p.fg}" fill-opacity=".9"`)
    if (shots.length) o += grid(shots, p, 680 * u, 60 * u, W - 680 * u - m, H - 120 * u, shots.length, u, fmtId).svg
    if (c.offer) o += offerBadge({ ...c, until: '' }, p, (shots.length ? 650 * u : W - m), H - m - 76 * u, u)
  } else { // business card (landscape)
    const u = W / 1000, m = 50 * u
    o += brandMark(c, m, m, 100 * u, p) + `<text x="${m + 124 * u}" y="${m + 66 * u}" font-size="${50 * u}" font-weight="800" fill="${p.fg}">${esc(wrap(c.name, 22)[0])}</text>`
    const ls = wrap(c.headline, 17); o += lines(ls, m, 265 * u, 56 * u, 64 * u, `font-weight="900" fill="${p.fg}"`)
    if (c.phone) o += `<text x="${m}" y="${H - m - 10 * u}" font-size="${44 * u}" font-weight="800" fill="${p.accent}">${esc(c.phone)}</text>`
    const qs = 330 * u; o += qrBox(c, W - m - qs, (H - qs) / 2, qs, p)
    o += `<text x="${W - m - qs / 2}" y="${(H + qs) / 2 + 40 * u}" font-size="${28 * u}" font-weight="700" text-anchor="middle" fill="${p.fg}">${esc(t.scan)}</text>`
  }
  return o + '</svg>'
}

export function svgToPngBlob(svg, w, h, scale = 1) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = w * scale; cv.height = h * scale
      const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, cv.width, cv.height)
      cv.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png')
    }
    img.onerror = () => reject(new Error('Could not render the design'))
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  })
}
