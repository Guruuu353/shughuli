// Comments with replies, likes, emoji and stickers; plus the floating hearts used by the feed and live.
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useStore } from '../lib/store'
import { api } from '../api/client'
import { ago } from '../lib/geo'
import { Avatar, Sheet, Skeleton } from './ui'
import ChatExtras from './ChatExtras'
import { PersonCard } from './Person'

export const EMOJI = ['❤️', '🔥', '👏', '😂', '😍', '🎉', '💯', '🙏']
export const mediaSrc = (u) => u // uploads are full addresses, bundled GIFs are served with the app
export const isSticker = (t) => /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s){1,12}$/u.test(t || '')

export function useHearts() {
  const [hearts, setHearts] = useState([])
  const n = useRef(0)
  const pop = useCallback((emoji = '❤️', x) => {
    const id = ++n.current
    setHearts((h) => [...h.slice(-24), { id, emoji, x: x ?? 70 + Math.random() * 22, d: (Math.random() - 0.5) * 80 }])
    setTimeout(() => setHearts((h) => h.filter((y) => y.id !== id)), 1900)
  }, [])
  const layer = <div className="hearts" aria-hidden="true">{hearts.map((h) => <i key={h.id} style={{ left: h.x + '%', '--d': h.d + 'px' }}>{h.emoji}</i>)}</div>
  return [layer, pop]
}

export function CommentSheet({ post, onClose, onCount }) {
  const { user } = useAuth()
  const { toast } = useStore()
  const nav = useNavigate()
  const [items, setItems] = useState(null)
  const [text, setText] = useState('')
  const [reply, setReply] = useState(null)
  const [who, setWho] = useState(null)
  const [open, setOpen] = useState({})
  const [err, setErr] = useState('')
  const input = useRef(null)
  useEffect(() => { api.get(`/posts/${post.id}/comments`, { limit: 100 }).then((r) => setItems(r.items)).catch((e) => setErr(e.message)) }, [post.id])
  const need = () => nav('/login?next=/feed')
  const send = async (value, mediaUrl) => {
    if (!user) return need()
    const body = value.trim(); if (!body && !mediaUrl) return
    try {
      const c = await api.post(`/posts/${post.id}/comments`, { text: body, ...(mediaUrl ? { mediaUrl } : {}), ...(reply ? { parentId: reply.id } : {}) })
      setItems((x) => [...(x || []), { likesCount: 0, liked: false, ...c }])
      if (c.parentId) setOpen((o) => ({ ...o, [c.parentId]: true }))
      if (!mediaUrl) setText(''); setReply(null); onCount(1)
    } catch (e) { toast(e.message, 'err') }
  }
  const like = async (c) => {
    if (!user) return need()
    try { const r = await api.post(`/comments/${c.id}/like`); setItems((x) => x.map((y) => (y.id === c.id ? { ...y, ...r } : y))) } catch (e) { toast(e.message, 'err') }
  }
  const report = async (c) => {
    if (!user) return need()
    const reason = window.prompt('What is wrong with this comment?'); if (!reason) return
    try { await api.post(`/posts/${post.id}/report`, { reason, commentId: c.id }); toast('Reported. Thank you.', 'ok') } catch (e) { toast(e.message, 'err') }
  }
  const top = (items || []).filter((c) => !c.parentId)
  const kids = (id) => (items || []).filter((c) => c.parentId === id)
  const Row = ({ c, small }) => (
    <div className={'cm' + (small ? ' reply' : '')}>
      <Avatar src={c.author.avatarUrl} emoji="🙂" size={small ? 28 : 36} />
      <div className="grow">
        <button type="button" className="namebtn small" onClick={() => setWho(c.author.id)}>{c.author.name}</button>
        {c.text && <div className={isSticker(c.text) ? 'sticker' : ''}>{c.text}</div>}
        {c.mediaUrl && <img className="chat-media" src={mediaSrc(c.mediaUrl)} alt="Shared picture" loading="lazy" />}
        <div className="cm-act"><span>{ago(c.createdAt)}</span><button type="button" onClick={() => { setReply(c); input.current?.focus() }}>Reply</button><button type="button" onClick={() => report(c)} aria-label="Report comment">⚑</button></div>
      </div>
      <button type="button" className={'cm-like' + (c.liked ? ' on' : '')} onClick={() => like(c)} aria-label="Like comment" aria-pressed={!!c.liked}>{c.liked ? '❤️' : '🤍'}<small>{c.likesCount || ''}</small></button>
    </div>
  )
  if (who) return <PersonCard id={who} onClose={() => setWho(null)} />
  return (
    <Sheet title={`Comments${items ? ` · ${items.length}` : ''}`} onClose={onClose}>
      <div className="cm-list">
        {!items && !err && <Skeleton h={40} n={3} r={10} />}
        {err && <p className="err small">{err}</p>}
        {items?.length === 0 && <p className="muted center pad">No comments yet. Start the conversation 👇</p>}
        {top.map((c) => (
          <div key={c.id}>
            {Row({ c })}
            {kids(c.id).length > 0 && !open[c.id] && <button type="button" className="linkbtn cm-more" onClick={() => setOpen({ ...open, [c.id]: true })}>View {kids(c.id).length} repl{kids(c.id).length > 1 ? 'ies' : 'y'}</button>}
            {open[c.id] && kids(c.id).map((k) => <React.Fragment key={k.id}>{Row({ c: k, small: true })}</React.Fragment>)}
          </div>
        ))}
      </div>
      <ChatExtras onEmoji={(e) => setText((t) => t + e)} onSend={(m) => send(m.text || '', m.mediaUrl)} onError={(m) => toast(m, 'err')} />
      {reply && <div className="small pill-note">Replying to <b>{reply.author.name}</b> <button type="button" className="x" onClick={() => setReply(null)} aria-label="Cancel reply">✕</button></div>}
      <form className="row gap8" onSubmit={(e) => { e.preventDefault(); send(text) }}>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={user ? (reply ? `Reply to ${reply.author.name}…` : 'Add a comment…') : 'Sign in to comment'} maxLength={500} aria-label="Comment" />
        <button className="btn sm" disabled={!text.trim()}>Send</button>
      </form>
    </Sheet>
  )
}
