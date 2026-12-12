import React, { useState, useEffect, useCallback } from 'react'
import './PinPad.css'

// Number pad + dots, shared by the lock screen and the PIN setup sheet.
// Remount it (change its `key`) to clear the entered digits.
//   length   4 or 6
//   onComplete(pin)  fires once all digits are in
//   error    shows the dots red + a shake
//   disabled blocks input (while verifying or locked out)
//   tone     'light' (sheet) or 'navy' (lock screen)
//   leftKey  optional node for the bottom-left slot (e.g. fingerprint)
export default function PinPad({ length = 4, onComplete, error = false, disabled = false, tone = 'light', leftKey = null }) {
  const [value, setValue] = useState('')

  const press = useCallback((d) => {
    if (disabled) return
    setValue(v => (v.length >= length ? v : v + d))
  }, [disabled, length])

  const back = useCallback(() => {
    if (disabled) return
    setValue(v => v.slice(0, -1))
  }, [disabled])

  useEffect(() => {
    if (value.length === length) onComplete?.(value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press, back])

  return (
    <div className={`pp pp--${tone} ${error ? 'pp--error' : ''}`}>
      <div className="pp-dots" role="img" aria-label={`${value.length} of ${length} digits entered`}>
        {Array.from({ length }).map((_, i) => (
          <span key={i} className={`pp-dot ${i < value.length ? 'pp-dot--on' : ''}`} />
        ))}
      </div>

      <div className="pp-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
          <button key={d} type="button" className="pp-key" onClick={() => press(d)} disabled={disabled}>{d}</button>
        ))}
        <div className="pp-slot">{leftKey}</div>
        <button type="button" className="pp-key" onClick={() => press('0')} disabled={disabled}>0</button>
        <button type="button" className="pp-key pp-key--ghost" onClick={back} disabled={disabled} aria-label="Delete last digit">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
            <path d="M17 9.5l-5 5M12 9.5l5 5" />
          </svg>
        </button>
      </div>
    </div>
  )
}
