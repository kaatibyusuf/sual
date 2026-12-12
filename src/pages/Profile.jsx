import ReferralProgress from '../components/ReferralProgress.jsx'
import React, { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase.js'
import { useStreakActivityDates, computeStreakFromDates } from '../lib/streakActivity.js'
import './Profile.css'
import { BadgesSection } from '../components/Badges.jsx'
import AccountabilityProfileEditor from '../components/AccountabilityProfileEditor.jsx'
import BiometricLockToggle from '../components/BiometricLockToggle.jsx'
import { useAccessibility } from '../accessibility/AccessibilityContext.jsx'
import { copyText } from '../lib/copyText.js'

const LEVELS = [
  { key: 'beginner',     label: 'Beginner',     arabic: 'مُبْتَدِئ' },
  { key: 'intermediate', label: 'Intermediate', arabic: 'مُتَوَسِّط' },
  { key: 'advanced',     label: 'Advanced',     arabic: 'مُتَقَدِّم' },
]

const FONT_SIZES = [
  { key: 'small',  label: 'Small',   px: '0.9rem' },
  { key: 'medium', label: 'Medium',  px: '1.1rem' },
  { key: 'large',  label: 'Large',   px: '1.3rem' },
  { key: 'xlarge', label: 'X-Large', px: '1.5rem' },
]

const PATHS = {
  chev: <path d="M9 6l6 6-6 6" />,
  back: <path d="M15 6l-6 6 6 6" />,
  camera: (<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  user: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>),
  book: <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13" />,
  coin: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 8v8" /></>),
  sliders: <path d="M5 7h9M18 7h1M5 17h1M10 17h9M14 4v6M8 14v6" />,
  people: (<><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></>),
  check: <path d="M5 12l4 4 10-10" />,
  flame: <path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.2 1 1.8 2 2 0-3-.5-5 1-8z" />,
}

function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pr-icon">
      {PATHS[name]}
    </svg>
  )
}

export default function Profile({ user, userLevel, setUserLevel, fontSize, setFontSize }) {
  const { announce } = useAccessibility()
  const [view, setView] = useState('main') // main | account | learning | rewards | preferences | accountability
  const [name, setName] = useState(user?.user_metadata?.full_name || '')
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [gender, setGenderState] = useState(null)
  const [genderLoading, setGenderLoading] = useState(false)
  const [avatarLoading, setAvatarLoading] = useState(false)
  const [levelLoading, setLevelLoading] = useState(false)
  const [success, setSuccess] = useState(null)
  const [error, setError] = useState(null)
  const [subscription, setSubscription] = useState(null)
  const [subLoading, setSubLoading] = useState(true)
  const fileRef = useRef()

  // Streak + quiz stats for the Me summary (same sources as the Today page)
  const { activeDateStrings } = useStreakActivityDates(user)
  const { streak, activeDates } = computeStreakFromDates(activeDateStrings)
  const [quizStats, setQuizStats] = useState({ count: 0, accuracy: null })
  useEffect(() => {
    if (!user) return
    let cancelled = false
    supabase.from('quiz_history').select('percentage').eq('user_id', user.id).then(({ data, error }) => {
      if (cancelled || error || !data) return
      const count = data.length
      const accuracy = count ? Math.round(data.reduce((s, r) => s + (Number(r.percentage) || 0), 0) / count) : null
      setQuizStats({ count, accuracy })
    })
    return () => { cancelled = true }
  }, [user])

  const [username, setUsernameState] = useState(null)
  const [usernameInput, setUsernameInput] = useState('')
  const [usernameLoading, setUsernameLoading] = useState(false)

  const [coinBalance, setCoinBalance] = useState(0)
  const [merchCode, setMerchCode] = useState(null)
  const [coinsLoading, setCoinsLoading] = useState(true)
  const [codeCopied, setCodeCopied] = useState(false)

  const [showCoinHistory, setShowCoinHistory] = useState(false)
  const [coinHistory, setCoinHistory] = useState([])
  const [coinHistoryLoading, setCoinHistoryLoading] = useState(false)
  const [coinHistoryLoaded, setCoinHistoryLoaded] = useState(false)

  useEffect(() => {
    if (!user) return
    fetchAvatar()
    fetchSubscription()
    fetchGender()
    fetchUsername()
    fetchCoins()
  }, [user])

  if (!user) return null

  const flashSuccess = (msg) => { setSuccess(msg); setError(null); announce(msg) }
  const flashError = (msg) => { setError(msg); setSuccess(null); announce(msg) }
  const go = (v) => { setView(v); setError(null); setSuccess(null); window.scrollTo?.(0, 0) }

  const fetchAvatar = async () => {
    if (!user) return
    const { data } = supabase.storage.from('avatars').getPublicUrl(`${user.id}/avatar`)
    if (data?.publicUrl) {
      const res = await fetch(data.publicUrl, { method: 'HEAD' }).catch(() => null)
      if (res?.ok) setAvatarUrl(data.publicUrl + '?t=' + Date.now())
    }
  }

  const fetchGender = async () => {
    try {
      const { data } = await supabase.from('profiles').select('gender').eq('id', user.id).maybeSingle()
      setGenderState(data?.gender || null)
    } catch (err) {
      console.error('Failed to load gender:', err)
    }
  }

  const fetchUsername = async () => {
    try {
      const { data, error } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle()
      if (error) throw error
      setUsernameState(data?.username || null)
      setUsernameInput(data?.username || '')
    } catch (err) {
      console.error('Failed to load username:', err)
    }
  }

  const fetchCoins = async () => {
    setCoinsLoading(true)
    try {
      const { data, error } = await supabase.rpc('get_my_coins_and_code')
      if (error) throw error
      const row = Array.isArray(data) ? data[0] : data
      setCoinBalance(row?.balance || 0)
      setMerchCode(row?.merch_code || null)
    } catch (err) {
      console.error('Failed to load coin balance:', err)
    } finally {
      setCoinsLoading(false)
    }
  }

  const fetchCoinHistory = async () => {
    setCoinHistoryLoading(true)
    try {
      const { data, error } = await supabase.rpc('get_my_coin_history', { limit_count: 30 })
      if (error) throw error
      setCoinHistory(data || [])
      setCoinHistoryLoaded(true)
    } catch (err) {
      console.error('Failed to load coin history:', err)
    } finally {
      setCoinHistoryLoading(false)
    }
  }

  const toggleCoinHistory = () => {
    const opening = !showCoinHistory
    setShowCoinHistory(opening)
    if (opening && !coinHistoryLoaded) fetchCoinHistory()
  }

  const handleCopyCode = async () => {
    if (!merchCode) return
    if (!(await copyText(merchCode))) return
    setCodeCopied(true)
    setTimeout(() => setCodeCopied(false), 2000)
  }

  const handleSetUsername = async () => {
    const trimmed = usernameInput.trim()
    if (!trimmed || trimmed === username || usernameLoading) return
    setUsernameLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const { error } = await supabase.rpc('set_my_username', { new_username: trimmed })
      if (error) throw error
      setUsernameState(trimmed)
      flashSuccess('Username saved.')
    } catch (err) {
      flashError(err.message)
    } finally {
      setUsernameLoading(false)
    }
  }

  const handleSetGender = async (value) => {
    if (value === gender || genderLoading) return
    setGenderLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const { error } = await supabase.from('profiles').upsert({ id: user.id, gender: value }, { onConflict: 'id' })
      if (error) throw error
      setGenderState(value)
      flashSuccess('Saved.')
    } catch (err) {
      flashError(err.message)
    } finally {
      setGenderLoading(false)
    }
  }

  const fetchSubscription = async () => {
    setSubLoading(true)
    try {
      const { data } = await supabase.from('subscriptions').select('*').eq('user_id', user.id).single()
      setSubscription(data)
    } catch {
      setSubscription(null)
    } finally {
      setSubLoading(false)
    }
  }

  const handleAvatarChange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) { flashError('Image must be under 2MB.'); return }
    setAvatarLoading(true)
    setError(null)
    try {
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(`${user.id}/avatar`, file, { upsert: true, contentType: file.type })
      if (uploadError) throw uploadError
      await fetchAvatar()
      flashSuccess('Profile picture updated.')
    } catch (err) {
      flashError(err.message)
    } finally {
      setAvatarLoading(false)
    }
  }

  const handleUpdateProfile = async () => {
    if (!name.trim()) { flashError('Name cannot be empty.'); return }
    setLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } })
      if (error) throw error
      flashSuccess('Profile updated successfully.')
    } catch (err) {
      flashError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleChangePassword = async () => {
    if (!newPassword || !confirmPassword) { flashError('Please fill in all password fields.'); return }
    if (newPassword.length < 6) { flashError('Password must be at least 6 characters.'); return }
    if (newPassword !== confirmPassword) { flashError('Passwords do not match.'); return }
    setLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      flashSuccess('Password changed successfully.')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      flashError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleChangeLevel = async (newLevel) => {
    if (newLevel === userLevel || levelLoading) return
    setLevelLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const { error } = await supabase
        .from('user_levels')
        .update({ current_level: newLevel, level_selected: true })
        .eq('user_id', user.id)
      if (error) throw error
      setUserLevel?.(newLevel)
      flashSuccess(`Level switched to ${newLevel.charAt(0).toUpperCase() + newLevel.slice(1)}.`)
    } catch (err) {
      flashError(err.message)
    } finally {
      setLevelLoading(false)
    }
  }

  const initials = name
    ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.email?.[0]?.toUpperCase() || 'U'

  const fmt = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const isPaid = subscription?.status === 'active'
  const memberSince = fmt(user?.created_at)
  const subStart = subscription?.started_at ? fmt(subscription.started_at) : null
  const subEnd = subscription?.expires_at ? fmt(subscription.expires_at) : null
  const daysLeft = subscription?.expires_at
    ? Math.max(0, Math.ceil((new Date(subscription.expires_at) - new Date()) / (1000 * 60 * 60 * 24)))
    : 0
  const currentLevelMeta = LEVELS.find(l => l.key === userLevel)
  const coinPct = Math.min(100, (coinBalance / 5000) * 100)

  const messages = (
    <>
      {error && <div className="pr-msg pr-msg--err" role="alert">{error}</div>}
      {success && <div className="pr-msg pr-msg--ok" role="status">{success}</div>}
    </>
  )

  const SubHeader = ({ title }) => (
    <header className="pr-subhead">
      <button className="pr-back" onClick={() => go('main')} aria-label="Back to Me">
        <Icon name="back" />
      </button>
      <h1 className="pr-subtitle">{title}</h1>
    </header>
  )

  // ── Sub-screens ──
  if (view === 'account') {
    return (
      <div className="page-content profile-page">
        <SubHeader title="Account" />
        {messages}

        <section className="pr-card">
          <label className="pr-label" htmlFor="pr-name">Full name</label>
          <input id="pr-name" type="text" className="pr-input" value={name}
            onChange={e => setName(e.target.value)} placeholder="Your full name" />
          <label className="pr-label" htmlFor="pr-email">Email address</label>
          <input id="pr-email" type="email" className="pr-input pr-input--off" value={user?.email} disabled />
          <p className="pr-hint">Email cannot be changed.</p>
          <button className="pr-btn" onClick={handleUpdateProfile} disabled={loading}>
            {loading ? 'Saving…' : 'Save changes'}
          </button>
        </section>

        <section className="pr-card">
          <p className="pr-card-title">Username</p>
          <p className="pr-desc">
            {username
              ? 'Shown on the leaderboard instead of your name.'
              : 'Set a username to appear on the leaderboard. 3-20 characters: letters, numbers, underscores only.'}
          </p>
          <div className="pr-inline">
            <input type="text" className="pr-input" value={usernameInput}
              onChange={e => setUsernameInput(e.target.value)} placeholder="e.g. student_of_ilm"
              maxLength={20} aria-label="Username" />
            <button className="pr-btn pr-btn--sm" onClick={handleSetUsername}
              disabled={usernameLoading || !usernameInput.trim() || usernameInput.trim() === username}>
              {usernameLoading ? 'Saving…' : 'Save'}
            </button>
          </div>
        </section>

        <section className="pr-card">
          <p className="pr-card-title">Gender</p>
          <p className="pr-desc">
            Required for Accountability Partners in Spaces. Pairing only ever matches the same gender.
          </p>
          <div className="pr-choices">
            {['male', 'female'].map(g => {
              const active = gender === g
              return (
                <button key={g}
                  className={`pr-choice${active ? ' pr-choice--on' : ''}`}
                  onClick={() => handleSetGender(g)}
                  disabled={genderLoading || active}
                  data-a11y-label={`${g}${active ? ', currently selected' : ''}`}>
                  {active && <Icon name="check" size={16} />} {g.charAt(0).toUpperCase() + g.slice(1)}
                </button>
              )
            })}
          </div>
        </section>

        <section className="pr-card">
          <p className="pr-card-title">Change password</p>
          <label className="pr-label" htmlFor="pr-pw1">New password</label>
          <input id="pr-pw1" type="password" className="pr-input" value={newPassword}
            onChange={e => setNewPassword(e.target.value)} placeholder="At least 6 characters" />
          <label className="pr-label" htmlFor="pr-pw2">Confirm new password</label>
          <input id="pr-pw2" type="password" className="pr-input" value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)} placeholder="Repeat new password" />
          <div className="pr-rules">
            <p className={`pr-rule${newPassword.length >= 6 ? ' pr-rule--ok' : ''}`}>
              {newPassword.length >= 6 ? '✓' : '○'} At least 6 characters
            </p>
            <p className={`pr-rule${newPassword && newPassword === confirmPassword ? ' pr-rule--ok' : ''}`}>
              {newPassword && newPassword === confirmPassword ? '✓' : '○'} Passwords match
            </p>
          </div>
          <button className="pr-btn" onClick={handleChangePassword} disabled={loading}>
            {loading ? 'Updating…' : 'Update password'}
          </button>
        </section>
      </div>
    )
  }

  if (view === 'learning') {
    return (
      <div className="page-content profile-page">
        <SubHeader title="Learning level" />
        {messages}
        <section className="pr-card">
          <p className="pr-desc">
            Switch anytime, including back down. Quiz performance still unlocks higher levels the normal way.
          </p>
          <div className="pr-levels">
            {LEVELS.map(lv => {
              const active = userLevel === lv.key
              return (
                <button key={lv.key}
                  className={`pr-level${active ? ' pr-level--on' : ''}`}
                  onClick={() => handleChangeLevel(lv.key)}
                  disabled={levelLoading || active}
                  data-a11y-label={`${lv.label}${active ? ', currently selected' : ''}`}>
                  <span className="pr-level-name">{lv.label}</span>
                  <span className="pr-level-ar arabic" lang="ar">{lv.arabic}</span>
                  {active && <span className="pr-level-tick"><Icon name="check" size={14} /></span>}
                </button>
              )
            })}
          </div>
        </section>
      </div>
    )
  }

  if (view === 'rewards') {
    return (
      <div className="page-content profile-page">
        <SubHeader title="Coins and rewards" />
        <section className="pr-card">
          <p className="pr-desc">
            Earned automatically: 1 coin per quiz question. Reach 5,000 to unlock a merchandise
            redemption code. No shipping needed, just send us the code.
          </p>
          <div className="pr-coin-row">
            <span className="pr-coin-big">{coinsLoading ? '—' : coinBalance.toLocaleString()}</span>
            <span className="pr-hint">/ 5,000 coins</span>
          </div>
          <div className="pr-track"><div className={`pr-track-fill${merchCode ? ' pr-track-fill--done' : ''}`} style={{ width: `${coinPct}%` }} /></div>

          {merchCode ? (
            <div className="pr-code">
              <span className="pr-code-text">{merchCode}</span>
              <button className="pr-btn pr-btn--sm pr-btn--outline" onClick={handleCopyCode}>
                {codeCopied ? 'Copied' : 'Copy code'}
              </button>
            </div>
          ) : !coinsLoading && (
            <p className="pr-hint">{(5000 - coinBalance).toLocaleString()} coins to go.</p>
          )}

          {coinBalance > 0 && (
            <>
              <button className="pr-link" onClick={toggleCoinHistory}>
                {showCoinHistory ? 'Hide history' : 'View history'}
              </button>
              {showCoinHistory && (
                <div className="pr-history">
                  {coinHistoryLoading ? (
                    <p className="pr-hint">Loading…</p>
                  ) : coinHistory.length === 0 ? (
                    <p className="pr-hint">No history yet.</p>
                  ) : (
                    coinHistory.map(row => (
                      <div key={row.id} className="pr-history-row">
                        <span>
                          {row.discipline
                            ? `${row.discipline.charAt(0).toUpperCase() + row.discipline.slice(1)} quiz`
                            : 'Quiz attempt'}
                          <span className="pr-history-date">
                            {new Date(row.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          </span>
                        </span>
                        <strong className="pr-history-amt">+{row.amount}</strong>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    )
  }

  if (view === 'preferences') {
    return (
      <div className="page-content profile-page">
        <SubHeader title="Preferences" />
        <section className="pr-card">
          <p className="pr-card-title">Security</p>
          <BiometricLockToggle user={user} />
        </section>

        {typeof fontSize !== 'undefined' && setFontSize && (
          <section className="pr-card">
            <p className="pr-card-title">Text size</p>
            <p className="pr-desc">Adjusts text size across the whole app.</p>
            <div className="pr-sizes">
              {FONT_SIZES.map(fs => {
                const active = fontSize === fs.key
                return (
                  <button key={fs.key}
                    className={`pr-size${active ? ' pr-size--on' : ''}`}
                    onClick={() => setFontSize(fs.key)}
                    disabled={active}
                    data-a11y-label={`${fs.label} text size${active ? ', currently selected' : ''}`}>
                    <span className="pr-size-a" style={{ fontSize: fs.px }}>A</span>
                    <span className="pr-size-l">{fs.label}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  if (view === 'accountability') {
    return (
      <div className="page-content profile-page">
        <SubHeader title="Accountability partner" />
        <AccountabilityProfileEditor user={user} />
      </div>
    )
  }

  // ── Main ──
  const rows = [
    { v: 'account', icon: 'user', tone: 'sky', label: 'Account', sub: 'Name, username, gender, password' },
    { v: 'learning', icon: 'book', tone: 'mint', label: 'Learning level', sub: currentLevelMeta?.label || 'Beginner' },
    { v: 'rewards', icon: 'coin', tone: 'amber', label: 'Coins and rewards', sub: coinsLoading ? 'Loading…' : `${coinBalance.toLocaleString()} coins` },
    { v: 'accountability', icon: 'people', tone: 'sky', label: 'Accountability partner', sub: 'Your Spaces pairing profile' },
    { v: 'preferences', icon: 'sliders', tone: 'mint', label: 'Preferences', sub: 'Security and text size' },
  ]

  return (
    <div className="page-content profile-page">
      <header
        className="pr-hero"
        data-a11y-label={`${name || user?.email}. ${user?.email}. Member since ${memberSince}.`}
      >
        <div className="pr-avatar-wrap">
          {avatarUrl
            ? <img src={avatarUrl} alt="Profile" className="pr-avatar" />
            : <div className="pr-avatar pr-avatar--init">{initials}</div>}
          {avatarLoading && <div className="pr-avatar-load"><div className="pr-spin" /></div>}
          <button className="pr-cam" onClick={() => fileRef.current.click()} disabled={avatarLoading} aria-label="Change photo">
            <Icon name="camera" size={16} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
        </div>
        <div className="pr-hero-text">
          <h1 className="pr-name">{name || user?.email}</h1>
          <div className="pr-chips">
            <span className="pr-chip pr-chip--amber">{currentLevelMeta?.label || 'Beginner'}</span>
            {isPaid && <span className="pr-chip pr-chip--sky">Spaces member</span>}
          </div>
        </div>
      </header>

      {messages}

      <section className="pr-streak" aria-label="Streak">
        <div className="pr-streak-top">
          <span className={`pr-streak-icon${streak > 0 ? '' : ' pr-streak-icon--off'}`}><Icon name="flame" size={24} /></span>
          <div className="pr-streak-text">
            <p className="pr-streak-title">{streak > 0 ? `${streak} day streak` : 'No streak yet'}</p>
            <p className="pr-streak-sub">{streak > 0 ? 'Finish a task today to keep it.' : 'Finish a task today to start one.'}</p>
          </div>
        </div>
        <div className="pr-week">
          {(() => {
            const today = new Date()
            const start = new Date(today); start.setDate(today.getDate() - today.getDay())
            return ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((l, i) => {
              const d = new Date(start); d.setDate(start.getDate() + i)
              const on = activeDates.has(d.toDateString())
              return (
                <div key={i} className="pr-day">
                  <span className={`pr-day-dot${on ? ' pr-day-dot--on' : ''}`} aria-label={`${d.toDateString()}${on ? ', active' : ''}`}>{on ? '✓' : ''}</span>
                  <span className="pr-day-l">{l}</span>
                </div>
              )
            })
          })()}
        </div>
      </section>

      <div className="pr-stats">
        <div className="pr-stat">
          <span className="pr-stat-v">{quizStats.count}</span>
          <span className="pr-stat-l">Quizzes</span>
        </div>
        <div className="pr-stat">
          <span className="pr-stat-v">{quizStats.accuracy === null ? '—' : `${quizStats.accuracy}%`}</span>
          <span className="pr-stat-l">Accuracy</span>
        </div>
        <div className="pr-stat">
          <span className="pr-stat-v">{coinsLoading ? '—' : coinBalance.toLocaleString()}</span>
          <span className="pr-stat-l">Coins</span>
        </div>
      </div>

      <BadgesSection user={user} />

      <section
        className={`pr-card pr-sub${isPaid ? ' pr-sub--on' : ''}`}
        data-a11y-label={isPaid
          ? `Spaces Membership: Active. Subscribed ${subStart}. Renews ${subEnd}. ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left.`
          : 'Spaces Membership: Not subscribed.'}
      >
        <div className="pr-sub-top">
          <div>
            <p className="pr-eyebrow">Spaces membership</p>
            <p className="pr-card-title">{isPaid ? 'Active' : 'Not subscribed'}</p>
          </div>
          <span className={`pr-pill ${isPaid ? 'pr-pill--ok' : 'pr-pill--off'}`}>{isPaid ? 'Subscribed' : 'Free'}</span>
        </div>

        <ReferralProgress user={user} />

        {isPaid && !subLoading && (
          <>
            <div className="pr-sub-grid">
              <div><p className="pr-eyebrow">Subscribed</p><p className="pr-sub-v">{subStart}</p></div>
              <div><p className="pr-eyebrow">Renews</p><p className="pr-sub-v">{subEnd}</p></div>
              <div>
                <p className="pr-eyebrow">Days left</p>
                <p className={`pr-sub-v ${daysLeft <= 5 ? 'pr-sub-v--warn' : 'pr-sub-v--ok'}`}>
                  {daysLeft} {daysLeft === 1 ? 'day' : 'days'}
                </p>
              </div>
            </div>
            <div className="pr-track"><div className="pr-track-fill" style={{ width: Math.min(100, (daysLeft / 30) * 100) + '%' }} /></div>
          </>
        )}

        {!isPaid && (
          <>
            <p className="pr-desc">
              Join Spaces to access the exclusive community, ask scholars, and learn with serious students.
            </p>
            <a href="/spaces" className="pr-btn pr-btn--link">Subscribe for ₦2,500/month</a>
          </>
        )}
      </section>

      <nav className="pr-list" aria-label="Settings">
        {rows.map(r => (
          <button key={r.v} className="pr-row" onClick={() => go(r.v)}>
            <span className={`pr-tile pr-tile--${r.tone}`}><Icon name={r.icon} size={20} /></span>
            <span className="pr-row-text">
              <span className="pr-row-title">{r.label}</span>
              <span className="pr-row-sub">{r.sub}</span>
            </span>
            <span className="pr-muted"><Icon name="chev" size={20} /></span>
          </button>
        ))}
      </nav>
    </div>
  )
}
