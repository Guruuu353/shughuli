import React, { useState } from 'react'

// Rules the server also enforces: 8+ characters with at least one letter and one number.
export function passwordScore(v) {
  const checks = [['8 or more characters', v.length >= 8], ['A letter', /[A-Za-z]/.test(v)], ['A number', /\d/.test(v)]]
  const ok = checks.every((c) => c[1])
  let score = checks.filter((c) => c[1]).length
  if (ok && (/[^A-Za-z0-9]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)))) score++
  if (ok && v.length >= 12) score++
  if (/^(password|12345678|qwerty|shughuli)/i.test(v)) score = Math.min(score, 2)
  return { checks, ok, score, label: !v ? '' : !ok || score < 3 ? 'Weak' : score === 3 ? 'Fair' : score === 4 ? 'Good' : 'Strong' }
}
export const passwordProblem = (pw, again) => (!passwordScore(pw).ok ? 'Use 8+ characters with a letter and a number' : pw !== again ? 'The two passwords do not match' : '')

// New password + retype, with a strength meter.
export default function NewPassword({ value, again, onChange, onAgain, error, label = 'Password' }) {
  const [show, setShow] = useState(false)
  const s = passwordScore(value)
  const mismatch = again.length > 0 && again !== value
  return (
    <div className="stack newpw">
      <label className="field"><span>{label}</span>
        <input name="password" type={show ? 'text' : 'password'} autoComplete="new-password" value={value} maxLength={72} onChange={(e) => onChange(e.target.value)} required aria-describedby="pw-rules" />
        {error && <small className="field-err" role="alert">{error}</small>}
      </label>
      {value && <div id="pw-rules">
        <div className={'pw-meter s' + Math.min(s.score, 5)}><i /><i /><i /><i /><i /></div>
        <div className="small pw-rules"><b>{s.label}</b>{s.checks.map(([t, ok]) => <span key={t} className={ok ? 'ok' : ''}>{ok ? '✓' : '○'} {t}</span>)}</div>
      </div>}
      <label className="field"><span>Retype password</span>
        <input type={show ? 'text' : 'password'} autoComplete="new-password" value={again} maxLength={72} onChange={(e) => onAgain(e.target.value)} required className={mismatch ? 'invalid' : ''} aria-invalid={mismatch} />
        {mismatch && <small className="field-err" role="alert">The two passwords do not match</small>}
        {again && !mismatch && <small className="green">✓ Passwords match</small>}
      </label>
      <label className="check small"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> <span>Show password</span></label>
    </div>
  )
}
