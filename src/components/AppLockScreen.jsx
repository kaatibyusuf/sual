import React, { useState, useEffect, useRef } from 'react'
import {
  verifyBiometric, isBiometricEnabled, isPinEnabled, getPinLength,
  verifyPin, getPinLockoutRemainingMs, disableAllLocks,
} from '../lib/biometricLock.js'
import PinPad from './PinPad.jsx'
import './AppLockScreen.css'

function formatWait(ms) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const FingerprintIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 11a2 2 0 0 0-2 2v1a2 2 0 0 0 4 0v-1a2 2 0 0 0-2-2z" />
    <path d="M8 13a4 4 0 0 1 8 0" />
    <path d="M5 13a7 7 0 0 1 14 0" />
    <path d="M12 17.5v1.5" />
  </svg>
)

export default function AppLockScreen({ onUnlock, onSignOut }) {
  const hasBio = isBiometricEnabled()
  const hasPin = isPinEnabled()

  const [bioStatus, setBioStatus] = useState('idle') // idle | verifying | error
  const [message, setMessage] = useState('')
  const [padError, setPadError] = useState(false)
  const [padKey, setPadKey] = useState(0)
  const [checking, setChecking] = useState(false)
  const [remaining, setRemaining] = useState(getPinLockoutRemainingMs())
  const [showRecovery, setShowRecovery] = useState(false)
  const timer = useRef(null)

  const attemptBiometric = async () => {
    setBioStatus('verifying')
    setMessage('')
    try {
      await verifyBiometric()
      onUnlock()
    } catch (err) {
      console.error('Biometric verification failed:', err)
      setBioStatus('error')
      setMessage(hasPin ? '' : 'Could not verify. Try again.')
    }
  }

  // Prompt biometric automatically on open so no extra tap is needed.
  useEffect(() => {
    if (hasBio) attemptBiometric()
    return () => clearTimeout(timer.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Cooldown countdown after too many wrong PINs.
  useEffect(() => {
    if (remaining <= 0) return undefined
    const id = setInterval(() => {
      const left = getPinLockoutRemainingMs()
      setRemaining(left)
      if (left <= 0) setMessage('')
    }, 500)
    return () => clearInterval(id)
  }, [remaining > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const handlePin = async (pin) => {
    setChecking(true)
    try {
      const res = await verifyPin(pin)
      if (res.ok) { onUnlock(); return }
      setPadError(true)
      if (res.locked) {
        setRemaining(res.remainingMs)
        setMessage('Too many wrong attempts.')
      } else {
        setMessage(`Wrong PIN. ${res.attemptsLeft} ${res.attemptsLeft === 1 ? 'try' : 'tries'} left.`)
      }
      timer.current = setTimeout(() => {
        setPadError(false)
        setPadKey(k => k + 1)
        setChecking(false)
      }, 450)
    } catch (err) {
      console.error('PIN verification failed:', err)
      setMessage('Could not check the PIN on this device.')
      setPadKey(k => k + 1)
      setChecking(false)
    }
  }

  // Signing out also turns the lock off on this device, so the next
  // person to sign in starts clean. The account and its data are untouched.
  const handleSignOut = () => {
    disableAllLocks()
    if (onSignOut) onSignOut()
    else onUnlock()
  }

  const lockedOut = remaining > 0
  const subtitle = lockedOut
    ? `Try again in ${formatWait(remaining)}`
    : message || (hasPin ? 'Enter your PIN to continue' : bioStatus === 'verifying' ? 'Verifying…' : 'Unlock to continue')

  return (
    <div className="alock-overlay">
      <div className="alock-content">
        <div className="arabic alock-wordmark">سُؤَال</div>
        <p className="alock-title">Sual is locked</p>
        <p className={`alock-sub ${(padError || lockedOut) ? 'alock-sub--bad' : ''}`} role="status">{subtitle}</p>

        {hasPin ? (
          <PinPad
            key={padKey}
            tone="navy"
            length={getPinLength()}
            onComplete={handlePin}
            error={padError}
            disabled={checking || lockedOut}
            leftKey={hasBio ? (
              <button type="button" className="pp-key pp-key--ghost" onClick={attemptBiometric} aria-label="Use fingerprint or face">
                <FingerprintIcon />
              </button>
            ) : null}
          />
        ) : (
          <>
            <div className={`alock-icon ${bioStatus === 'verifying' ? 'alock-icon--pulsing' : ''}`}>
              <FingerprintIcon />
            </div>
            {bioStatus === 'error' && (
              <button className="alock-btn" onClick={attemptBiometric}>Try again</button>
            )}
          </>
        )}

        <button className="alock-recovery-link" onClick={() => setShowRecovery(v => !v)}>
          {hasPin ? 'Forgot PIN?' : 'Trouble unlocking?'}
        </button>

        {showRecovery && (
          <div className="alock-recovery-box">
            <p>Signing out turns the app lock off on this device. Your account and data are safe. Sign in again to continue.</p>
            <button className="alock-btn alock-btn--secondary" onClick={handleSignOut}>
              Sign out and reset lock
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
