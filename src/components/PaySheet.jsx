import React, { useEffect, useRef, useState } from 'react'
import { Sheet } from './ui'
import { api } from '../api/client'
import { useSocketEvent } from '../api/hooks'
import { money } from '../lib/geo'
import { Tick, Confetti } from './Celebrate'

// Follows an M-Pesa STK payment: polls GET /payments/:id (and listens to the payment:update socket event).
// props: paymentId, amount, phone, onSuccess(payment), onClose, onRetry()
export default function PaySheet({ paymentId, amount, phone, onSuccess, onClose, onRetry }) {
  const [pay, setPay] = useState(null)
  const [netErr, setNetErr] = useState('')
  const done = useRef(false)
  const apply = (p) => {
    setPay(p)
    if (p.status === 'success' && !done.current) { done.current = true; setTimeout(() => onSuccess?.(p), 900) }
  }
  useEffect(() => {
    let stop = false
    const tick = async () => {
      try { const p = await api.get(`/payments/${paymentId}`); if (!stop) { setNetErr(''); apply(p) } } catch (e) { if (!stop) setNetErr(e.message) }
    }
    tick()
    const iv = setInterval(() => { if (!done.current) tick() }, 1500)
    return () => { stop = true; clearInterval(iv) }
  }, [paymentId]) // eslint-disable-line
  useSocketEvent('payment:update', (p) => { if (p.id === paymentId) api.get(`/payments/${paymentId}`).then(apply).catch(() => {}) })

  const st = pay?.status || 'pending'
  const failed = ['failed', 'cancelled'].includes(st)
  const ok = st === 'success'
  return (
    <Sheet title="M-Pesa payment" onClose={ok ? () => {} : onClose}>
      <div className="center pad" aria-live="polite">
        {ok && <Confetti />}
        {ok ? <Tick size={72} /> : <div style={{ fontSize: 48 }} aria-hidden="true">{failed ? '⚠️' : '📲'}</div>}
        <h3>{ok ? 'Payment received' : failed ? (st === 'cancelled' ? 'Payment cancelled' : 'Payment failed') : 'Check your phone'}</h3>
        <p className="muted">
          {ok ? `${money(amount)} paid${pay?.receipt ? ` · receipt ${pay.receipt}` : ''}.`
            : failed ? (pay?.resultDesc || 'The payment did not go through.')
              : `Enter your M-Pesa PIN on ${phone || 'your phone'} to pay ${money(amount)}.`}
        </p>
        {!ok && !failed && <div className="spinner" style={{ margin: '12px auto' }} />}
        {netErr && <p className="err small">{netErr}</p>}
        {failed && onRetry && <button className="btn full" onClick={onRetry}>Try again</button>}
        {failed && <button className="linkbtn" onClick={onClose} style={{ marginTop: 8 }}>Close</button>}
      </div>
    </Sheet>
  )
}
