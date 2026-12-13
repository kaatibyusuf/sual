import React from 'react'
import './TextSizeStepper.css'

// Text size runs 0-100 in steps of 5. 50 is the default (16px).
// Old saved values (small / medium / large / xlarge) are mapped on read.
const LEGACY = { small: 10, medium: 50, large: 70, xlarge: 85 }
const STEP = 5

function toValue(key) {
  if (Object.prototype.hasOwnProperty.call(LEGACY, key)) return LEGACY[key]
  const n = Number(key)
  if (!Number.isFinite(n)) return 50
  return Math.min(100, Math.max(0, Math.round(n / STEP) * STEP))
}

export default function TextSizeStepper({ fontSize, setFontSize }) {
  const value = toValue(fontSize)
  const set = (n) => setFontSize(String(Math.min(100, Math.max(0, n))))

  return (
    <div className="ts">
      <div className="ts-row">
        <button
          type="button"
          className="ts-btn"
          onClick={() => set(value - STEP)}
          disabled={value <= 0}
          aria-label="Decrease text size"
          data-a11y-label="Decrease text size"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>

        <div className="ts-mid">
          <div className="ts-val" role="status" aria-live="polite" data-a11y-label={`Text size ${value} out of 100`}>{value}</div>
          <div className="ts-track" aria-hidden="true"><span className="ts-fill" style={{ width: `${value}%` }} /></div>
        </div>

        <button
          type="button"
          className="ts-btn"
          onClick={() => set(value + STEP)}
          disabled={value >= 100}
          aria-label="Increase text size"
          data-a11y-label="Increase text size"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>

      <p className="ts-sample">Ask. Learn. Remember.</p>

      <button type="button" className="ts-reset" onClick={() => set(50)} disabled={value === 50}>
        Reset to default
      </button>
    </div>
  )
}
