// Emoji, sticker, GIF and picture picker shared by live chat and comments.
import React, { useRef, useState } from 'react'
import { api } from '../api/client'

const EMOJI_SETS = {
  '😀': '😀 😂 🤣 😊 😍 🥰 😘 😎 🤩 🥳 😋 🤔 🙄 😴 😢 😭 😡 🤯 😱 🤗 🤭 🫡 😇 🙃',
  '👍': '👍 👎 👏 🙌 🙏 💪 🤝 👌 ✌️ 🤞 👋 🫶 ☝️ 👇 👉 ✊',
  '❤️': '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💯 🔥 ✨ ⭐ 🎉 🎊 🎁 🏆 🥇 ✅',
  '🛒': '🛒 🛍️ 🛵 🚚 📦 💰 💵 🧺 👕 👟 📱 💻 🔧 🧱 🌱 💊 ⛽ 🔥 🏪 📍',
  '🍔': '🍔 🍟 🍕 🍗 🍖 🌭 🥗 🍛 🍲 🍚 🍞 🥚 🥑 🍅 🥬 🍌 🍉 🍊 🥛 ☕ 🥤 🎂',
}
const STICKERS = ['🔥🔥🔥', '😍😍', '👏👏👏', '🤝', '🎉🥳', '🛵💨', '😋🍗', '🛍️✨', '💪🏾', '🥇', '🙌🏾', '😂🤣']
export const GIFS = ['karibu', 'asante', 'sawa', 'moto', 'poa', 'bei', 'nataka', 'wow', 'hongera', 'niko'].map((n) => `/gifs/${n}.gif`)

export default function ChatExtras({ onEmoji, onSend, onError, disabled }) {
  const [tab, setTab] = useState(null)
  const [set, setSet] = useState('😀')
  const [busy, setBusy] = useState(false)
  const file = useRef(null)
  const send = (m) => { setTab(null); onSend(m) }
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    if (f.size > 8 * 1024 * 1024) return onError?.('Pictures and GIFs can be up to 8 MB')
    setBusy(true)
    try { const r = await api.upload(f, 'image'); send({ mediaUrl: r.url }) } catch (er) { onError?.(er.message) } finally { setBusy(false) }
  }
  const toggle = (k) => setTab(tab === k ? null : k)
  return (
    <div className="extras">
      <div className="extras-bar">
        <button type="button" className={tab === 'emoji' ? 'on' : ''} onClick={() => toggle('emoji')} disabled={disabled}>😀 Emoji</button>
        <button type="button" className={tab === 'gif' ? 'on' : ''} onClick={() => toggle('gif')} disabled={disabled}>GIF</button>
        <button type="button" className={tab === 'sticker' ? 'on' : ''} onClick={() => toggle('sticker')} disabled={disabled}>🧩 Stickers</button>
        <button type="button" onClick={() => file.current.click()} disabled={disabled || busy}>{busy ? 'Sending…' : '🖼️ Photo'}</button>
        <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" onChange={pick} />
      </div>
      {tab === 'emoji' && <div className="extras-panel">
        <div className="extras-sets">{Object.keys(EMOJI_SETS).map((k) => <button type="button" key={k} className={set === k ? 'on' : ''} onClick={() => setSet(k)}>{k}</button>)}</div>
        <div className="extras-emoji">{EMOJI_SETS[set].split(' ').map((e) => <button type="button" key={e} onClick={() => onEmoji(e)} aria-label={`Add ${e}`}>{e}</button>)}</div>
      </div>}
      {tab === 'gif' && <div className="extras-panel extras-gifs">{GIFS.map((g) => <button type="button" key={g} onClick={() => send({ mediaUrl: g })} aria-label={`Send GIF ${g.split('/')[2].replace('.gif', '')}`}><img src={g} alt="" loading="lazy" /></button>)}</div>}
      {tab === 'sticker' && <div className="extras-panel stickers">{STICKERS.map((s) => <button type="button" key={s} onClick={() => send({ text: s })}>{s}</button>)}</div>}
    </div>
  )
}
