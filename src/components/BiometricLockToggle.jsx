import React, { useState, useEffect, useRef } from 'react'
import {
  isBiometricSupported, isBiometricEnabled, enableBiometricLock, disableBiometricLock,
  isPinEnabled, getPinLength, setPin, disablePin, verifyPin,
} from '../lib/biometricLock.js'
import PinPad from './PinPad.jsx'
import './BiometricLockToggle.css'

function formatWait(ms) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// Bottom sheet that handles every PIN flow:
//   create  choose length -> enter -> confirm
//   change  verify current -> create flow
//   remove  verify current -> PIN removed
function PinSheet({ mode, onClose, onDone }) {
  const [step, setStep] = useState(mode === 'create' ? 'create' : 'verify') // verify | create | confirm
  const [length, setLength] = useState(mode === 'create' ? 4 : getPinLength())
  const [first, setFirst] = useState('')
  const [padKey, setPadKey] = useState(0)
  const [padError, setPadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const flash = (text, after) => {
    setMessage(text)
    setPadError(true)
    setBusy(true)
    timer.current = setTimeout(() => {
      setPadError(false)
      setPadKey(k => k + 1)
      setBusy(false)
      if (after) after()
    }, 450)
  }

  const onVerify = async (pin) => {
    setBusy(true)
    const res = await verifyPin(pin)
    if (res.ok) {
      if (mode === 'remove') {
        disablePin()
        onDone('removed')
      } else {
        setMessage('')
        setStep('create')
        setPadKey(k => k + 1)
        setBusy(false)
      }
      return
    }
    if (res.locked) flash(`Too many wrong tries. Wait ${formatWait(res.remainingMs)}.`)
    else flash(`Wrong PIN. ${res.attemptsLeft} ${res.attemptsLeft === 1 ? 'try' : 'tries'} left.`)
  }

  const onCreate = (pin) => {
    setFirst(pin)
    setMessage('')
    setStep('confirm')
    setPadKey(k => k + 1)
  }

  const onConfirm = async (pin) => {
    if (pin !== first) {
      flash('The PINs did not match. Start again.', () => { setStep('create'); setFirst('') })
      return
    }
    setBusy(true)
    try {
      await setPin(pin)
      onDone('set')
    } catch (err) {
      console.error('Saving PIN failed:', err)
      flash('Could not save the PIN on this device.', () => { setStep('create'); setFirst('') })
    }
  }

  const heading = {
    verify: mode === 'remove' ? 'Enter your PIN to turn it off' : 'Enter your current PIN',
    create: mode === 'change' ? 'Choose a new PIN' : 'Create a PIN',
    confirm: 'Confirm your PIN',
  }[step]

  const handler = step === 'verify' ? onVerify : step === 'create' ? onCreate : onConfirm
  const padLength = step === 'verify' ? getPinLength() : length

  return (
    <div className="pinsheet-overlay" onClick={onClose}>
      <div className="pinsheet" role="dialog" aria-modal="true" aria-label={heading} onClick={e => e.stopPropagation()}>
        <div className="pinsheet-grab" aria-hidden="true" />
        <p className="pinsheet-title">{heading}</p>
        <p className={`pinsheet-sub ${padError ? 'pinsheet-sub--bad' : ''}`} role="status">
          {message || (step === 'create' ? 'You will use it to open Sual on this device.' : ' ')}
        </p>

        {step === 'create' && (
          <div className="pinsheet-seg" role="radiogroup" aria-label="PIN length">
            {[4, 6].map(n => (
              <button
                key={n} type="button" role="radio" aria-checked={length === n}
                className={`pinsheet-seg-btn ${length === n ? 'pinsheet-seg-btn--on' : ''}`}
                onClick={() => { setLength(n); setPadKey(k => k + 1) }}
              >
                {n} digits
              </button>
            ))}
          </div>
        )}

        <PinPad key={`${step}-${length}-${padKey}`} length={padLength} onComplete={handler} error={padError} disabled={busy} />

        <button type="button" className="pinsheet-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}

function Switch({ on, busy, onClick, label }) {
  return (
    <button
      className={`blt-switch ${on ? 'blt-switch--on' : ''}`}
      onClick={onClick} disabled={busy} role="switch" aria-checked={on} aria-label={label}
    >
      <span className="blt-switch-knob" />
    </button>
  )
}

export default function BiometricLockToggle({ user }) {
  const [supported, setSupported] = useState(null) // null = checking
  const [bioOn, setBioOn] = useState(isBiometricEnabled())
  const [pinOn, setPinOn] = useState(isPinEnabled())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [sheet, setSheet] = useState(null) // null | 'create' | 'change' | 'remove'

  useEffect(() => { isBiometricSupported().then(setSupported) }, [])

  const toggleBio = async () => {
    setError(null)
    setBusy(true)
    try {
      if (bioOn) {
        disableBiometricLock()
        setBioOn(false)
      } else {
        await enableBiometricLock(user?.id, user?.email)
        setBioOn(true)
      }
    } catch (err) {
      console.error('Biometric lock toggle failed:', err)
      setError('Could not set that up. Your device may have cancelled or does not support this.')
    } finally {
      setBusy(false)
    }
  }

  const handleSheetDone = () => {
    setPinOn(isPinEnabled())
    setSheet(null)
  }

  return (
    <div className="als">
      <div className="blt-row">
        <div>
          <p className="blt-title">PIN lock</p>
          <p className="blt-sub">
            {pinOn ? `A ${getPinLength()}-digit PIN opens Sual on this device.` : 'Use a 4 or 6 digit PIN to open Sual on this device.'}
          </p>
          {pinOn && (
            <button type="button" className="blt-link" onClick={() => setSheet('change')}>Change PIN</button>
          )}
        </div>
        <Switch on={pinOn} onClick={() => setSheet(pinOn ? 'remove' : 'create')} label="PIN lock" />
      </div>

      {supported !== null && (
        supported ? (
          <div className="blt-row">
            <div>
              <p className="blt-title">Fingerprint / Face Unlock</p>
              <p className="blt-sub">Require your fingerprint or face to open Sual on this device.</p>
              {error && <p className="blt-error">{error}</p>}
            </div>
            <Switch on={bioOn} busy={busy} onClick={toggleBio} label="Fingerprint or face unlock" />
          </div>
        ) : (
          <div className="blt-row blt-row--unsupported">
            <div>
              <p className="blt-title">Fingerprint / Face Unlock</p>
              <p className="blt-sub">Not available on this device or browser.</p>
            </div>
          </div>
        )
      )}

      {sheet && <PinSheet mode={sheet} onClose={() => setSheet(null)} onDone={handleSheetDone} />}
    </div>
  )
}
