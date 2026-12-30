import React, { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { useSocketEvent } from '../api/hooks'
import { getSocket } from '../api/socket'
import { usePartner } from './ctx'
import { errMsg, useToast } from './lib'
import { TextIn } from './ui'
import ChatExtras from '../components/ChatExtras'
import { PersonCard } from '../components/Person'
import { isSticker, useHearts } from '../components/Social'

// Map getUserMedia failures to something a shop owner can act on.
export function camError(e) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return { kind: 'insecure', msg: 'Your browser blocks the camera on this page. Open Shughuli over https (the real site, not an http link) and use a current browser.' }
  switch (e?.name) {
    case 'NotAllowedError': case 'SecurityError': case 'PermissionDeniedError': return { kind: 'denied', msg: 'Camera or microphone permission was denied. Tap the lock icon next to the web address, allow Camera and Microphone, then press Try again.' }
    case 'NotFoundError': case 'DevicesNotFoundError': return { kind: 'none', msg: 'No camera or microphone was found. Plug one in (or switch to the external link option) and press Try again.' }
    case 'NotReadableError': case 'TrackStartError': case 'AbortError': return { kind: 'busy', msg: 'The camera is being used by another app or browser tab. Close it (Zoom, Meet, another tab) and press Try again.' }
    case 'OverconstrainedError': return { kind: 'constraint', msg: 'That camera is not available. Pick another one from the list.' }
    default: return { kind: 'other', msg: 'Could not start the camera: ' + (e?.message || 'unknown error') }
  }
}

let iceCache = null
async function getIce() {
  if (iceCache && Date.now() - iceCache.at < 300000) return iceCache.v
  try { const r = await api.get('/live/ice'); iceCache = { at: Date.now(), v: r.iceServers?.length ? r.iceServers : [{ urls: 'stun:stun.l.google.com:19302' }] } }
  catch { iceCache = { at: Date.now(), v: [{ urls: 'stun:stun.l.google.com:19302' }] } }
  return iceCache.v
}

export function LivePage() {
  const toast = useToast()
  const { provider } = usePartner()
  const [title, setTitle] = useState('')
  const [transport, setTransport] = useState('webrtc')
  const [embed, setEmbed] = useState('')
  const [session, setSession] = useState(null)
  const [existing, setExisting] = useState(null)
  const [viewers, setViewers] = useState(0)
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [stream, setStream] = useState(null)
  const [err, setErr] = useState(null)
  const [devs, setDevs] = useState({ cams: [], mics: [] })
  const [camId, setCamId] = useState(''), [micId, setMicId] = useState(''), [facing, setFacing] = useState('user')
  const [micOn, setMicOn] = useState(true), [camOn, setCamOn] = useState(true)
  const [peers, setPeers] = useState(0)
  const [videoEl, setVideoEl] = useState(null)
  const [who, setWho] = useState(null)
  const [switching, setSwitching] = useState(false)
  const lock = useRef(false)
  const [hearts, pop] = useHearts()
  const streamRef = useRef(null), pcs = useRef(new Map()), pending = useRef(new Map()), sid = useRef(null)

  // The <video> is the same element in setup and live view; attach the stream whenever either side changes.
  useEffect(() => {
    if (!videoEl) return
    videoEl.srcObject = stream || null
    if (stream) videoEl.play?.().catch(() => {})
  }, [stream, videoEl])

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      setDevs({ cams: all.filter((d) => d.kind === 'videoinput'), mics: all.filter((d) => d.kind === 'audioinput') })
    } catch { /* ignore */ }
  }, [])
  useEffect(() => {
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices)
  }, [refreshDevices])

  const releaseCamera = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setStream(null) }
  const closePeers = () => { pcs.current.forEach((pc) => { try { pc.close() } catch { /* */ } }); pcs.current.clear(); pending.current.clear(); setPeers(0) }
  useEffect(() => () => { releaseCamera(); closePeers(); if (sid.current) getSocket().emit('live:leave', { id: sid.current }) }, []) // eslint-disable-line

  const SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } }
  const audioOpts = (mId) => ({ ...(mId ? { deviceId: { exact: mId } } : {}), echoCancellation: true, noiseSuppression: true })
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  // Phones take a moment to let go of a camera, so a "busy" answer is tried again before giving up.
  const media = async (c) => {
    for (let i = 0; ; i++) {
      try { return await navigator.mediaDevices.getUserMedia(c) } catch (e) {
        if (i >= 2 || !['NotReadableError', 'TrackStartError', 'AbortError'].includes(e.name)) throw e
        await wait(400 * (i + 1))
      }
    }
  }
  const show = (s) => {
    streamRef.current = s
    s.getAudioTracks().forEach((t) => { t.enabled = micOn }); s.getVideoTracks().forEach((t) => { t.enabled = camOn })
    setStream(s)
    // hand the new tracks to people already watching, without reconnecting them
    pcs.current.forEach((pc) => pc.getSenders().forEach((snd) => { const nt = s.getTracks().find((t) => t.kind === snd.track?.kind); if (nt) snd.replaceTrack(nt).catch(() => {}) }))
    const vt = s.getVideoTracks()[0]?.getSettings?.()
    if (vt?.deviceId) setCamId(vt.deviceId)
    if (vt?.facingMode) setFacing(vt.facingMode)
    refreshDevices()
  }

  // Open camera and microphone. Anything already open is released first: most phones allow one camera at a time.
  const startCamera = async () => {
    setErr(null)
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setErr(camError()); return null }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    const video = camId ? { deviceId: { ideal: camId }, ...SIZE } : { facingMode: facing, ...SIZE }
    let s
    try { s = await media({ video, audio: audioOpts(micId) }) }
    catch (e) {
      try {
        if (e.name === 'OverconstrainedError') s = await media({ video: true, audio: true })
        else if (e.name === 'NotFoundError') { s = await media({ video }); toast('No microphone found: streaming without sound', 'err') }
        else throw e
      } catch (e2) { releaseCamera(); setErr(camError(e2)); return null }
    }
    show(s)
    return s
  }

  // Change only the camera: close the old one, open the new one, and go back to the old one if that fails.
  const switchCamera = async (want) => {
    const cur = streamRef.current
    if (!cur) return startCamera()
    if (lock.current) return
    lock.current = true; setSwitching(true); setErr(null)
    const old = cur.getVideoTracks()[0]
    const back = old?.getSettings?.().deviceId
    old?.stop()
    try {
      let got
      try { got = await media({ video: { ...want, ...SIZE } }) }
      catch (e) {
        got = await media({ video: back ? { deviceId: { ideal: back }, ...SIZE } : true })
        toast('That camera would not open, kept the previous one', 'err')
      }
      show(new MediaStream([...got.getVideoTracks(), ...cur.getAudioTracks()]))
    } catch (e) { setErr(camError(e)) } finally { lock.current = false; setSwitching(false) }
  }
  const pickCam = (id) => { setCamId(id); switchCamera({ deviceId: { exact: id } }) }
  const pickMic = async (id) => {
    setMicId(id)
    const cur = streamRef.current; if (!cur) return
    try { const got = await media({ audio: audioOpts(id) }); cur.getAudioTracks().forEach((t) => t.stop()); show(new MediaStream([...cur.getVideoTracks(), ...got.getAudioTracks()])) } catch (e) { toast(camError(e).msg, 'err') }
  }
  const flip = () => { const f = facing === 'user' ? 'environment' : 'user'; setFacing(f); switchCamera({ facingMode: { exact: f } }) }
  const toggleMic = () => { const v = !micOn; setMicOn(v); streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = v }) }
  const toggleCam = () => { const v = !camOn; setCamOn(v); streamRef.current?.getVideoTracks().forEach((t) => { t.enabled = v }) }

  // Existing live session of this shop (e.g. after a refresh)
  useEffect(() => { api.get('/live').then((r) => setExisting((r.items || []).find((s) => s.provider?.id === provider.id) || null)).catch(() => {}) }, [provider.id])

  const join = (id) => new Promise((res, rej) => getSocket().emit('live:join', { id }, (a) => (a?.ok ? res(a) : rej(new Error(a?.error === 'not_live' ? 'Session is not live' : 'Could not join the live room')))))
  const begin = async (resume) => {
    setBusy(true)
    try {
      const needCam = (resume?.transport || transport) === 'webrtc'
      if (needCam && !streamRef.current && !(await startCamera())) return
      const s = resume || await api.post('/live/start', { title: title.trim(), transport, embedUrl: transport === 'embed' ? embed.trim() : null })
      sid.current = s.id
      const a = await join(s.id)
      setViewers(a.viewers || 0); setMsgs((s.messages || []).slice(-30)); setSession(s); setExisting(null)
      toast(resume ? 'Resumed your live session' : 'You are live!')
    } catch (e) { toast(errMsg(e), 'err') } finally { setBusy(false) }
  }
  const end = async (id = session?.id) => {
    try { await api.post(`/live/${id}/end`) } catch (e) { toast(errMsg(e), 'err') }
    closePeers(); releaseCamera(); sid.current = null; setSession(null); setExisting(null); setViewers(0); toast('Live session ended')
  }

  // Viewer-initiated negotiation: viewer sends an offer, we answer with our camera tracks. ICE may arrive early, so buffer it.
  const onOffer = async (p) => {
    if (p.id !== sid.current || !streamRef.current) return
    const vid = p.from
    try { pcs.current.get(vid)?.close() } catch { /* */ }
    const pc = new RTCPeerConnection({ iceServers: await getIce() })
    pcs.current.set(vid, pc)
    streamRef.current.getTracks().forEach((t) => pc.addTrack(t, streamRef.current))
    pc.onicecandidate = (e) => e.candidate && getSocket().emit('live:ice', { id: sid.current, to: vid, candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate })
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && pcs.current.get(vid) === pc) { if (pc.connectionState !== 'disconnected') pcs.current.delete(vid); try { pc.close() } catch { /* */ } pcs.current.delete(vid) }
      setPeers([...pcs.current.values()].filter((x) => x.connectionState === 'connected').length)
    }
    await pc.setRemoteDescription(p.sdp)
    for (const c of pending.current.get(vid) || []) await pc.addIceCandidate(c).catch(() => {})
    pending.current.delete(vid)
    const ans = await pc.createAnswer(); await pc.setLocalDescription(ans)
    getSocket().emit('live:answer', { id: sid.current, to: vid, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } })
  }
  useSocketEvent('live:offer', (p) => { onOffer(p).catch(() => {}) })
  useSocketEvent('live:ice', (p) => {
    if (p.id !== sid.current || !p.candidate) return
    const pc = pcs.current.get(p.from)
    if (pc?.remoteDescription) pc.addIceCandidate(p.candidate).catch(() => {})
    else pending.current.set(p.from, [...(pending.current.get(p.from) || []), p.candidate])
  })
  useSocketEvent('live:viewers', (p) => { if (p.id === sid.current) setViewers(p.count) })
  useSocketEvent('live:message', (m) => setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m].slice(-80))))
  useSocketEvent('live:message-removed', (p) => setMsgs((l) => l.filter((m) => m.id !== p.messageId)))
  useSocketEvent('live:reaction', (p) => { if (p.id === sid.current) pop(p.emoji) })
  useSocketEvent('live:ended', (p) => { if (p.id === sid.current) { closePeers(); releaseCamera(); sid.current = null; setSession(null) } })
  // After a network drop the socket reconnects with a new id: rejoin as host so viewers can re-offer.
  useEffect(() => {
    if (!session) return
    const sock = getSocket()
    const again = () => { if (sid.current) sock.emit('live:join', { id: sid.current }, () => {}) }
    sock.on('connect', again)
    return () => sock.off('connect', again)
  }, [session])

  const post = (m) => getSocket().emit('live:chat', { id: session.id, ...m }, (a) => a?.error && toast('Message not sent', 'err'))
  const send = () => { if (!text.trim()) return; post({ text: text.trim() }); setText('') }
  const remove = (mid) => api.del(`/live/${session.id}/messages/${mid}`).catch((e) => toast(errMsg(e), 'err'))
  const chatEnd = useRef(); useEffect(() => { chatEnd.current?.scrollIntoView?.({ block: 'nearest' }) }, [msgs.length])

  const isCam = session ? session.transport === 'webrtc' : transport === 'webrtc'
  const preview = isCam && (
    <div className="stack" style={{ gap: 8 }}>
      <div style={{ position: 'relative' }}>
        <video ref={setVideoEl} autoPlay muted playsInline className="cam" aria-label="Camera preview" data-testid="cam-preview" style={{ width: '100%', minHeight: 180, background: '#000', borderRadius: 14, objectFit: 'cover', maxHeight: 360 }} />
        {!stream && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', textAlign: 'center', padding: 12 }}>{err ? '' : 'Camera is off'}</div>}
      </div>
      {err && <div className="card note" role="alert"><b>{err.kind === 'denied' ? 'Permission needed' : err.kind === 'insecure' ? 'Secure connection needed' : 'Camera problem'}</b><p className="small">{err.msg}</p><button className="btn sm" onClick={() => startCamera()}>Try again</button></div>}
      <div className="row gap8 wrap">
        {!stream ? <button className="btn sm" onClick={() => startCamera()}>📷 Start camera</button> : <>
          <button className="btn ghost sm" onClick={toggleMic}>{micOn ? '🎤 Mic on' : '🔇 Mic off'}</button>
          <button className="btn ghost sm" onClick={toggleCam}>{camOn ? '📹 Video on' : '🚫 Video off'}</button>
          <button className="btn ghost sm" onClick={flip} disabled={switching}>{switching ? 'Switching…' : '🔄 Front / back'}</button>
          {!session && <button className="btn ghost sm" onClick={releaseCamera}>⏹ Stop camera</button>}</>}
      </div>
      {stream && (devs.cams.length > 1 || devs.mics.length > 1) && <div className="pt-two">
        {devs.cams.length > 1 && <label className="small">Camera<select aria-label="Camera device" value={camId} onChange={(e) => pickCam(e.target.value)}>{devs.cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera ' + (i + 1)}</option>)}</select></label>}
        {devs.mics.length > 1 && <label className="small">Microphone<select aria-label="Microphone device" value={micId} onChange={(e) => pickMic(e.target.value)}>{devs.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone ' + (i + 1)}</option>)}</select></label>}
      </div>}
    </div>
  )

  if (session) return (
    <div className="page pt-page">
      <div className="row between"><h1 className="h1"><span className="live-tag">● LIVE</span> {session.title}</h1><button className="btn red sm" onClick={() => end()}>End stream</button></div>
      <div className="pt-live">
        <div className="stack">
          {hearts}
          {isCam ? preview : <div className="card"><b>Streaming via external link</b><p className="small muted break">{session.embedUrl}</p></div>}
          <div className="row gap10 between"><span className="pt-pill green">👁 {viewers} watching</span>{isCam && <span className="muted small" data-testid="peer-count">{peers} receiving video</span>}</div>
        </div>
        <div className="card pt-chat">
          <b>Live chat</b>
          <div className="pt-chat-l">{msgs.length ? msgs.map((m) => (
            <div key={m.id} className="small chatrow">
              <span className="grow"><button type="button" className="namebtn" onClick={() => setWho(m.userId)}>{m.name}:</button>{' '}{m.text && <span className={isSticker(m.text) ? 'sticker' : ''}>{m.text}</span>}
                {m.mediaUrl && <img className="chat-media" src={m.mediaUrl} alt="Shared picture" />}</span>
              <button type="button" className="chat-x" onClick={() => remove(m.id)} aria-label="Remove this message">✕</button>
            </div>
          )) : <span className="muted small">No messages yet.</span>}<div ref={chatEnd} /></div>
          <ChatExtras onEmoji={(e) => setText((t) => t + e)} onSend={post} onError={(m) => toast(m, 'err')} />
          <div className="row gap8"><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Say something…" aria-label="Chat message" /><button className="btn sm" onClick={send}>Send</button></div>
        </div>
      </div>
      {who && <PersonCard id={who} onClose={() => setWho(null)} />}
    </div>
  )
  return (
    <div className="page pt-page">
      <h1 className="h1">Go live</h1>
      <p className="muted small">Stream your shop or work to customers in the Shughuli feed. Your followers get notified.</p>
      {existing && <div className="card note"><b>You have a live session in progress</b><p className="small">“{existing.title}” is still marked live.</p><div className="row gap8"><button className="btn sm" onClick={() => api.get('/live/' + existing.id).then((r) => begin({ ...existing, ...r }))} disabled={busy}>Resume streaming</button><button className="btn red sm" onClick={() => end(existing.id)}>End it</button></div></div>}
      <div className="card stack">
        <TextIn label="Title" req value={title} onChange={setTitle} placeholder="e.g. Fresh vegetables just arrived!" maxLength={120} />
        <div className="seg full"><button className={transport === 'webrtc' ? 'on' : ''} onClick={() => setTransport('webrtc')}>📷 Camera</button><button className={transport === 'embed' ? 'on' : ''} onClick={() => setTransport('embed')}>🔗 YouTube / embed URL</button></div>
        {transport === 'embed' && <TextIn label="Embed / stream URL" value={embed} onChange={setEmbed} placeholder="https://www.youtube.com/embed/…" hint="Paste an embeddable YouTube/Facebook live URL" />}
        {transport === 'webrtc' && <>{preview}<small className="muted">Check yourself in the preview first. Keep this screen open while streaming. On mobile data, viewers may need a TURN server (ask the Shughuli admin if video does not reach them).</small></>}
        <button className="btn lg full" disabled={busy || title.trim().length < 2 || (transport === 'embed' && !/^https?:\/\//.test(embed))} onClick={() => begin()}>{busy ? 'Starting…' : '● Start live'}</button>
      </div>
    </div>
  )
}
