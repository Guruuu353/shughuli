// An image that shows a tidy placeholder instead of the browser's broken-picture icon.
import React, { useEffect, useState } from 'react'

export default function SmartImg({ src, emoji = '🛍️', className = '', alt = '', ...rest }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [src])
  if (!src || bad) return <span className={'img-ph ' + className} aria-hidden="true">{emoji}</span>
  return <img src={src} alt={alt} className={className} loading="lazy" onError={() => setBad(true)} {...rest} />
}
