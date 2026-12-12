// src/lib/biometricLock.js
//
// Local device-lock. Two independent methods, either or both:
//   1. Biometric: WebAuthn platform authenticator (Face ID / fingerprint)
//   2. PIN: 4 or 6 digits, stored only as a salted PBKDF2 hash on the device
//
// This is a LOCAL GATE, not a server-verified auth flow. It protects
// against someone picking up an already-signed-in phone and opening
// the app, but does not replace Supabase auth, which remains the real
// security boundary for the user's data. Nothing here leaves the device,
// so the lock works fully offline.

const ENABLED_KEY = 'sual-biolock-enabled'
const CREDENTIAL_KEY = 'sual-biolock-credential-id'
const UNLOCKED_SESSION_KEY = 'sual-biolock-unlocked'
const LAST_HIDDEN_KEY = 'sual-biolock-last-hidden'

const PIN_ENABLED_KEY = 'sual-pinlock-enabled'
const PIN_HASH_KEY = 'sual-pinlock-hash'
const PIN_SALT_KEY = 'sual-pinlock-salt'
const PIN_LEN_KEY = 'sual-pinlock-length'
const PIN_FAILS_KEY = 'sual-pinlock-fails'
const PIN_LOCKUNTIL_KEY = 'sual-pinlock-lockuntil'

// Re-lock if the app was backgrounded for longer than this.
export const RELOCK_AFTER_MS = 60 * 1000

// After this many wrong PINs in a row the pad is locked for a while.
// Each further block of failures doubles the wait (30s, 60s, 2m ... 15m).
export const PIN_MAX_ATTEMPTS = 5
const PIN_BASE_LOCKOUT_MS = 30 * 1000
const PIN_MAX_LOCKOUT_MS = 15 * 60 * 1000
const PBKDF2_ITERATIONS = 150000

function bufferToBase64(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
}

function base64ToBuffer(base64) {
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer
}

// ---------------------------------------------------------------- state

export function isBiometricEnabled() {
  return localStorage.getItem(ENABLED_KEY) === 'true'
}

export function isPinEnabled() {
  return localStorage.getItem(PIN_ENABLED_KEY) === 'true'
}

// True if ANY lock method is on.
export function isLockEnabled() {
  return isBiometricEnabled() || isPinEnabled()
}

// ------------------------------------------------------------ biometric

export async function isBiometricSupported() {
  if (!window.PublicKeyCredential) return false
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

// Registers a new platform credential and enables biometric unlock.
export async function enableBiometricLock(userId, userEmail) {
  const challenge = crypto.getRandomValues(new Uint8Array(32))

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Sual', id: window.location.hostname },
      user: {
        id: new TextEncoder().encode(userId),
        name: userEmail || 'sual-user',
        displayName: userEmail || 'Sual User',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })

  if (!credential) throw new Error('Could not register biometric credential')

  localStorage.setItem(CREDENTIAL_KEY, bufferToBase64(credential.rawId))
  localStorage.setItem(ENABLED_KEY, 'true')
  sessionStorage.setItem(UNLOCKED_SESSION_KEY, 'true') // don't immediately re-prompt right after enabling
  return true
}

export function disableBiometricLock() {
  localStorage.removeItem(CREDENTIAL_KEY)
  localStorage.removeItem(ENABLED_KEY)
  if (!isPinEnabled()) sessionStorage.removeItem(UNLOCKED_SESSION_KEY)
}

// Prompts the platform authenticator. Resolves true on success,
// throws on cancellation/failure so the caller can show a retry state.
export async function verifyBiometric() {
  const credentialId = localStorage.getItem(CREDENTIAL_KEY)
  if (!credentialId) throw new Error('No biometric credential registered on this device')

  const challenge = crypto.getRandomValues(new Uint8Array(32))

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ id: base64ToBuffer(credentialId), type: 'public-key' }],
      userVerification: 'required',
      timeout: 60000,
    },
  })

  if (!assertion) throw new Error('Verification failed')
  sessionStorage.setItem(UNLOCKED_SESSION_KEY, 'true')
  return true
}

// ------------------------------------------------------------------ PIN

async function derivePinHash(pin, saltBytes) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key, 256,
  )
  return bufferToBase64(bits)
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function isValidPin(pin) {
  return /^(\d{4}|\d{6})$/.test(pin)
}

// 4 or 6 — the length of the saved PIN (default 4 if none).
export function getPinLength() {
  return Number(localStorage.getItem(PIN_LEN_KEY)) === 6 ? 6 : 4
}

// Saves a new PIN (replacing any old one) and enables PIN unlock.
export async function setPin(pin) {
  if (!isValidPin(pin)) throw new Error('PIN must be 4 or 6 digits')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derivePinHash(pin, salt)
  localStorage.setItem(PIN_SALT_KEY, bufferToBase64(salt))
  localStorage.setItem(PIN_HASH_KEY, hash)
  localStorage.setItem(PIN_LEN_KEY, String(pin.length))
  localStorage.setItem(PIN_ENABLED_KEY, 'true')
  localStorage.removeItem(PIN_FAILS_KEY)
  localStorage.removeItem(PIN_LOCKUNTIL_KEY)
  sessionStorage.setItem(UNLOCKED_SESSION_KEY, 'true') // don't re-prompt right after setting it
  return true
}

export function disablePin() {
  ;[PIN_ENABLED_KEY, PIN_HASH_KEY, PIN_SALT_KEY, PIN_LEN_KEY, PIN_FAILS_KEY, PIN_LOCKUNTIL_KEY]
    .forEach(k => localStorage.removeItem(k))
  if (!isBiometricEnabled()) sessionStorage.removeItem(UNLOCKED_SESSION_KEY)
}

// Milliseconds left on the wrong-PIN cooldown (0 if none).
export function getPinLockoutRemainingMs() {
  const until = Number(localStorage.getItem(PIN_LOCKUNTIL_KEY) || 0)
  return Math.max(0, until - Date.now())
}

// Checks a PIN. Returns:
//   { ok: true }
//   { ok: false, locked: true,  remainingMs }          cooldown active
//   { ok: false, locked: false, attemptsLeft, remainingMs }  wrong PIN
export async function verifyPin(pin) {
  const remaining = getPinLockoutRemainingMs()
  if (remaining > 0) return { ok: false, locked: true, remainingMs: remaining }

  const storedHash = localStorage.getItem(PIN_HASH_KEY)
  const storedSalt = localStorage.getItem(PIN_SALT_KEY)
  if (!storedHash || !storedSalt) return { ok: false, locked: false, attemptsLeft: PIN_MAX_ATTEMPTS, remainingMs: 0 }

  const hash = await derivePinHash(pin, new Uint8Array(base64ToBuffer(storedSalt)))
  if (safeEqual(hash, storedHash)) {
    localStorage.removeItem(PIN_FAILS_KEY)
    localStorage.removeItem(PIN_LOCKUNTIL_KEY)
    sessionStorage.setItem(UNLOCKED_SESSION_KEY, 'true')
    return { ok: true }
  }

  const fails = Number(localStorage.getItem(PIN_FAILS_KEY) || 0) + 1
  localStorage.setItem(PIN_FAILS_KEY, String(fails))

  if (fails % PIN_MAX_ATTEMPTS === 0) {
    const block = fails / PIN_MAX_ATTEMPTS
    const wait = Math.min(PIN_BASE_LOCKOUT_MS * 2 ** (block - 1), PIN_MAX_LOCKOUT_MS)
    localStorage.setItem(PIN_LOCKUNTIL_KEY, String(Date.now() + wait))
    return { ok: false, locked: true, remainingMs: wait }
  }
  return { ok: false, locked: false, attemptsLeft: PIN_MAX_ATTEMPTS - (fails % PIN_MAX_ATTEMPTS), remainingMs: 0 }
}

// Turns every lock method off on this device (used on sign-out).
export function disableAllLocks() {
  disableBiometricLock()
  disablePin()
  sessionStorage.removeItem(UNLOCKED_SESSION_KEY)
}

// ------------------------------------------------------------- lifecycle

// True only if some lock is enabled AND this browser session hasn't
// been unlocked yet (a fresh app launch clears sessionStorage).
export function shouldShowLockScreen() {
  if (!isLockEnabled()) return false
  return sessionStorage.getItem(UNLOCKED_SESSION_KEY) !== 'true'
}

// Call on document visibility change. Forces a re-lock if the app was
// backgrounded longer than RELOCK_AFTER_MS.
export function trackVisibilityForRelock() {
  if (!isLockEnabled()) return
  if (document.visibilityState === 'hidden') {
    sessionStorage.setItem(LAST_HIDDEN_KEY, String(Date.now()))
  } else if (document.visibilityState === 'visible') {
    const lastHidden = Number(sessionStorage.getItem(LAST_HIDDEN_KEY) || 0)
    if (lastHidden && Date.now() - lastHidden > RELOCK_AFTER_MS) {
      sessionStorage.removeItem(UNLOCKED_SESSION_KEY)
    }
  }
}
