import { api } from '../api/client'

export const MAX_VIDEO = 40 * 1024 * 1024
// Shrink a photo to <=1600px on the long side and 80% JPEG before upload. GIFs and tiny files pass through unchanged.
export async function compressImage(file, max = 1600, quality = 0.8) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That image could not be read')); i.src = url })
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    if (k === 1 && file.size < 400 * 1024 && file.type === 'image/jpeg') return file
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k)
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height)
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size && k === 1) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } finally { URL.revokeObjectURL(url) }
}
export async function uploadImage(file) { const f = await compressImage(file); return api.upload(f, 'image') }

// First frame of a video as a JPEG File (for the poster), or null.
async function videoPoster(file) {
  const url = URL.createObjectURL(file)
  try {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(rej, 6000) })
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2)
    await new Promise((res) => { v.onseeked = res; setTimeout(res, 1500) })
    const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight)); const cv = document.createElement('canvas'); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k
    cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height)
    const b = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.75)); return b ? new File([b], 'poster.jpg', { type: 'image/jpeg' }) : null
  } catch { return null } finally { URL.revokeObjectURL(url) }
}
// -> { type:'image'|'gif'|'video', url, poster }
export async function uploadMedia(file) {
  if (file.type.startsWith('video/')) {
    if (file.size > MAX_VIDEO) throw new Error('Videos can be at most 40 MB. Trim it or record a shorter clip.')
    const r = await api.upload(file, 'video'); const pf = await videoPoster(file)
    let poster = null; if (pf) { try { poster = (await api.upload(pf, 'image')).url } catch { /* optional */ } }
    return { type: 'video', url: r.url, poster }
  }
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo, GIF or video')
  const r = await uploadImage(file)
  return { type: file.type === 'image/gif' ? 'gif' : 'image', url: r.url, poster: null }
}
