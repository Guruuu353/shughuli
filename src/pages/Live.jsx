import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useApi } from '../api/hooks'
import { api } from '../api/client'
import { getSocket } from '../api/socket'
import { useAuth } from '../auth/AuthProvider'
import { useStore } from '../lib/store'
import { Empty, ErrorBox, Skeleton } from '../components/ui'
import { useSocketEvent } from '../api/hooks'
import { EMOJI, useHearts, isSticker } from '../components/Social'
import { Avatar, shareLink } from '../components/ui'
import ChatExtras from '../components/ChatExtras'
import { PersonCard } from '../components/Person'

export function LiveList() {
  const { data, loading, error, reload } = useApi('/live')
  useSocketEvent('live:started', () => reload())
  return (
    <div className="page">
      <h1 className="h1">🔴 Live now</h1>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Skeleton h={120} n={2} />}
      {data && data.items.length === 0 && <Empty emoji="🎥" text="Nobody is live right now. Check the feed for videos and offers."><Link className="btn" to="/feed">Open feed</Link></Empty>}
      <div className="stack cols">{(data?.items || []).map((s, i) => (
        <Link key={s.id} to={`/live/${s.id}`} className="card live-row" style={{ background: `linear-gradient(135deg,hsl(${(i * 70 + 150) % 360} 55% 32%),hsl(${(i * 70 + 210) % 360} 60% 22%))`, color: '#fff' }}>
          <span className="live-tag">● LIVE · {s.viewersNow} watching</span><b style={{ fontSize: 18 }}>{s.title}</b><span>{s.provider.name}</span></Link>))}</div>
    </div>
  )
}

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }]

export function LiveView() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const { toast } = useStore()
  const { data: s, loading, error } = useApi(`/live/${id}`, undefined, { deps: [id] })
  const [msgs, setMsgs] = useState([])
  const [viewers, setViewers] = useState(0)
  const [text, setText] = useState('')
  const [ended, setEnded] = useState(false)
  const [vstate, setVstate] = useState('connecting') // connecting | playing | nohost
  const video = useRef(null)
  const chatEnd = useRef(null)
  const pcRef = useRef(null)
  const [hearts, pop] = useHearts()
  const [muted, setMuted] = useState(true)
  const [following, setFollowing] = useState(false)
  const [who, setWho] = useState(null)
  const [said, setSaid] = useState(null)
  const sentAt = useRef(0)
  useSocketEvent('live:reaction', (p) => { if (p.id !== id) return; pop(p.emoji); if (p.name) setSaid(`${p.name.split(' ')[0]} ${p.emoji}`) })
  useSocketEvent('live:message-removed', (p) => { if (p.id === id) setMsgs((x) => x.filter((m) => m.id !== p.messageId)) })
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 2200); return () => clearTimeout(t) }, [said])

  useEffect(() => { if (s) { setMsgs(s.messages || []); setViewers(s.viewersNow); setEnded(s.status !== 'live') } }, [s])
  useEffect(() => { chatEnd.current?.scrollIntoView({ block: 'nearest' }) }, [msgs.length])

  // socket: join room, chat, presence
  useEffect(() => {
    if (!s || s.status !== 'live') return
    const sock = getSocket()
    let stop = false, retry = null
    const closePc = () => { try { pcRef.current?.close() } catch { /* */ } pcRef.current = null }
    const startRtc = async () => {
      closePc()
      if (s.transport === 'embed') return
      const pc = new RTCPeerConnection({ iceServers: await api.get('/live/ice').then((r) => r.iceServers || r.ice || ICE).catch(() => ICE) })
      pcRef.current = pc
      pc.addTransceiver('video', { direction: 'recvonly' }); pc.addTransceiver('audio', { direction: 'recvonly' })
      pc.ontrack = (e) => { if (video.current && e.streams[0]) { video.current.srcObject = e.streams[0]; setVstate('playing'); video.current.play?.().catch(() => {}) } }
      pc.onicecandidate = (e) => { if (e.candidate) sock.emit('live:ice', { id, candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }) }
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer)
      sock.emit('live:offer', { id, sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : { type: offer.type, sdp: offer.sdp } })
      clearTimeout(retry); retry = setTimeout(() => { if (!stop && pcRef.current === pc && pc.connectionState !== 'connected' && !video.current?.srcObject) setVstate('nohost') }, 12000)
    }
    const join = () => sock.emit('live:join', { id }, (ack) => {
      if (stop) return
      if (ack?.error === 'not_live') return setEnded(true)
      if (ack?.viewers != null) setViewers(ack.viewers)
      if (s.transport === 'embed') return setVstate('playing')
      if (!ack?.hostSocketId) { setVstate('nohost'); retry = setTimeout(join, 6000); return }
      setVstate('connecting'); startRtc().catch(() => setVstate('nohost'))
    })
    const onMsg = (m) => setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x.slice(-99), m]))
    const onViewers = (p) => { if (p.id === id) setViewers(p.count) }
    const onEnd = () => { setEnded(true); closePc() }
    const onHostLeft = () => { closePc(); setVstate('nohost'); retry = setTimeout(join, 6000) }
    const onAnswer = async (p) => { const pc = pcRef.current; if (!pc || p.id !== id) return; try { await pc.setRemoteDescription(typeof p.sdp === 'string' ? { type: 'answer', sdp: p.sdp } : p.sdp) } catch { /* */ } }
    const onIce = async (p) => { const pc = pcRef.current; if (!pc || p.id !== id || !p.candidate) return; try { await pc.addIceCandidate(p.candidate) } catch { /* */ } }
    sock.on('live:message', onMsg); sock.on('live:viewers', onViewers); sock.on('live:ended', onEnd); sock.on('live:host-left', onHostLeft); sock.on('live:answer', onAnswer); sock.on('live:ice', onIce); sock.on('connect', join)
    join()
    return () => { stop = true; clearTimeout(retry); sock.emit('live:leave', { id }); sock.off('live:message', onMsg); sock.off('live:viewers', onViewers); sock.off('live:ended', onEnd); sock.off('live:host-left', onHostLeft); sock.off('live:answer', onAnswer); sock.off('live:ice', onIce); sock.off('connect', join); closePc() }
  }, [s?.id, s?.status]) // eslint-disable-line

  const needLogin = () => nav(`/login?next=${encodeURIComponent('/live/' + id)}`)
  const post = (m) => {
    if (!user) return needLogin()
    getSocket().emit('live:chat', { id, ...m }, (ack) => { if (ack?.error) api.post(`/live/${id}/message`, m).catch((er) => toast(er.message, 'err')) })
  }
  const send = (e) => {
    e.preventDefault()
    const t = text.trim(); if (!t) return
    if (user) setText('')
    post({ text: t })
  }

  const react = (emoji) => {
    if (Date.now() - sentAt.current < 140) return
    sentAt.current = Date.now()
    getSocket().emit('live:react', { id, emoji })
  }
  const follow = async () => {
    if (!user) return nav(`/login?next=${encodeURIComponent('/live/' + id)}`)
    try { const r = await api.post(`/follow/${s.provider.id}`); setFollowing(r.following) } catch (e) { toast(e.message, 'err') }
  }

  if (loading && !s) return <div className="page"><Skeleton h={300} /></div>
  if (error) return <div className="page"><button className="back" onClick={() => nav('/live')}>← Live</button><ErrorBox error={error} /></div>
  if (!s) return null
  return (
    <div className="liveroom" data-testid="live-room">
      <div className="live-stage" onClick={() => !ended && react('❤️')}>
        {ended ? <div className="slide-text"><span style={{ fontSize: 56 }}>🏁</span><b>This live session has ended</b><Link className="btn" to="/feed">Back to the feed</Link></div>
          : s.transport === 'embed' && s.embedUrl ? <iframe title={s.title} src={s.embedUrl} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
            : (<><video ref={video} autoPlay playsInline muted={muted} style={{ display: vstate === 'playing' ? 'block' : 'none' }} />
              {vstate !== 'playing' && <div className="slide-text">{vstate === 'connecting' ? <><div className="spinner" /><p>Connecting to the stream…</p></> : <><span style={{ fontSize: 48 }}>📡</span><p><b>The host isn’t streaming video yet.</b></p><p className="small">You can still chat. We’ll connect automatically when they start.</p></>}</div>}</>)}
      </div>
      {hearts}
      {who && <PersonCard id={who} onClose={() => setWho(null)} />}
      <header className="live-top">
        <button type="button" className="glass" onClick={() => nav('/feed')} aria-label="Close">✕</button>
        <Link to={`/p/${s.provider.id}`} className="glass live-host"><Avatar src={s.provider.logoUrl} emoji="🎥" size={32} /><span><b>{s.provider.name}</b><small>{s.title}</small></span></Link>
        <button type="button" className="btn sm" onClick={follow}>{following ? '✓ Following' : '＋ Follow'}</button>
        {!ended && <span className="live-tag">● {viewers}</span>}
      </header>
      <div className="live-bottom">
        {said && <div className="live-said" aria-live="polite">{said}</div>}
        <div className="live-msgs" aria-live="polite">{msgs.map((m) => (
          <div key={m.id}>
            <button type="button" className="chatname" onClick={() => setWho(m.userId)}>{m.name}</button>{' '}
            {m.text && <span className={isSticker(m.text) ? 'sticker' : ''} onClick={() => setText(`@${m.name.split(' ')[0]} `)}>{m.text}</span>}
            {m.mediaUrl && <img className="chat-media" src={m.mediaUrl} alt="Shared picture" onLoad={() => chatEnd.current?.scrollIntoView({ block: 'nearest' })} />}
          </div>
        ))}<div ref={chatEnd} /></div>
        {!ended && (
          <>
            <div className="emojibar glassy">{EMOJI.map((e) => <button type="button" key={e} onClick={() => react(e)} aria-label={`React ${e}`}>{e}</button>)}</div>
            <ChatExtras onEmoji={(e) => setText((t) => t + e)} onSend={post} onError={(m) => toast(m, 'err')} />
            <form className="row gap8" onSubmit={send}>
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={user ? 'Say something… (tap a name to reply)' : 'Sign in to chat'} aria-label="Chat message" />
              <button className="btn sm">Send</button>
              {s.transport !== 'embed' && <button type="button" className="glass" onClick={() => { setMuted(!muted); video.current?.play?.().catch(() => {}) }} aria-label={muted ? 'Turn sound on' : 'Mute'}>{muted ? '🔇' : '🔊'}</button>}
              <button type="button" className="glass" onClick={() => shareLink({ title: s.title, text: s.provider.name, url: location.href }, toast)} aria-label="Share">↗️</button>
              <Link className="glass" to={`/p/${s.provider.id}`} aria-label="Shop products">🛒</Link>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
