import React from 'react'

// The mark: an "S" drawn as a delivery route, from the pickup dot to the drop-off pin.
export default function Logo({ className = 'logo-mark', size }) {
  return <img className={className} src="/favicon.svg" alt="" width={size} height={size} />
}
