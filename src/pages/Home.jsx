import DailyReminder, { useDailyReminderVisible } from '../components/DailyReminder.jsx'
import MilestoneCelebration, { checkStreakMilestone } from '../components/MilestoneCelebration.jsx'
import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { toHijriString } from '../lib/hijri.js'
import { getPrayerStatus, fetchAladhanTimings, minutesTo12h } from '../lib/prayerTimes.js'
import { STORIES } from '../data/stories.js'
import { DISCIPLINES } from '../data/knowledge.js'
import SpacesCTA from '../components/SpacesCTA.jsx'
import { generateStreakCard } from '../lib/shareCard.js'
import { useStreakActivityDates, computeStreakFromDates } from '../lib/streakActivity.js'
import './Home.css'

// ── Helpers ────────────────────────────────────────────────────────

function disciplineName(id) {
  if (id === 'mixed') return 'All Disciplines (Mixed)'
  const d = DISCIPLINES.find(x => x.id === id)
  return d?.name || id
}

// Real Date at HH:MM today, or tomorrow if that moment has passed
// (the Isha-to-Fajr midnight wrap).
function buildTargetDate(baseDate, targetMinutes) {
  if (targetMinutes === null || targetMinutes === undefined) return null
  const d = new Date(baseDate)
  d.setHours(0, 0, 0, 0)
  d.setMinutes(targetMinutes)
  if (d <= baseDate) d.setDate(d.getDate() + 1)
  return d
}

function formatRemaining(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || totalSeconds < 0) return '--'
  const mins = Math.max(0, Math.ceil(totalSeconds / 60))
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

// How far through the current prayer window we are (0-1), with the
// midnight wraparound handled.
function getWindowProgress(currentMinutes, nextMinutes, nowMinutes) {
  if (nextMinutes === null || nextMinutes === undefined) return 0
  const start = currentMinutes ?? 0
  let end = nextMinutes
  if (end <= start) end += 1440
  let now = nowMinutes
  if (now < start) now += 1440
  const total = end - start
  if (total <= 0) return 0
  return Math.min(1, Math.max(0, (now - start) / total))
}

// Computed, not static: is tomorrow a Monday or Thursday?
function getFastingTip(date) {
  const tomorrow = new Date(date)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const day = tomorrow.getDay()
  if (day === 1) {
    return {
      dayName: 'Monday',
      blurb: 'The Prophet ﷺ mentioned this was the day of his birth and the day revelation first came to him.',
      source: 'Sahih Muslim',
    }
  }
  if (day === 4) {
    return {
      dayName: 'Thursday',
      blurb: "Deeds are reported to be presented to Allah on Mondays and Thursdays, and it's reported the Prophet ﷺ loved for his deeds to be presented while he was fasting.",
      source: 'Tirmidhi',
    }
  }
  return null
}

// A short rotating set of well-known verses, one per day. Translations
// are meanings, not word-for-word.
const AYAHS = [
  { ar: 'وَالَّذِينَ جَاهَدُوا فِينَا لَنَهْدِيَنَّهُمْ سُبُلَنَا', en: 'Those who strive for Us, We will surely guide them to Our paths.', ref: "Qur'an 29:69" },
  { ar: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا', en: 'Indeed, with hardship comes ease.', ref: "Qur'an 94:5" },
  { ar: 'وَقُل رَّبِّ زِدْنِي عِلْمًا', en: 'And say: My Lord, increase me in knowledge.', ref: "Qur'an 20:114" },
  { ar: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ', en: 'Verily, in the remembrance of Allah do hearts find rest.', ref: "Qur'an 13:28" },
  { ar: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا', en: 'Allah does not burden a soul beyond what it can bear.', ref: "Qur'an 2:286" },
]

function ayahForToday(date) {
  const start = new Date(date.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((date - start) / 86400000)
  return AYAHS[dayOfYear % AYAHS.length]
}

// ── Icons (24x24 line icons, one set for the whole page) ───────────

const PATHS = {
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  chev: <path d="M9 6l6 6-6 6" />,
  check: <path d="M5 12l4 4 10-10" />,
  quiz: (<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /></>),
  cards: (<><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h6" /></>),
  story: (<><path d="M6 3h9l3 3v15H6z" /><path d="M9 11h6M9 15h6" /></>),
  book: <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13" />,
  repeat: (<><path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></>),
  flame: <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2 2 2 0-3-1-5 1-8z" />,
  share: <path d="M12 3v12M8 7l4-4 4 4M5 13v7h14v-7" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  lantern: (<><path d="M12 2v2.5M9 4.5h6M8 7.5h8v3.5c3 2 3 8.5 0 10.5H8c-3-2-3-8.5 0-10.5z" /></>),
  trophy: (<><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1" /></>),
  gift: (<><rect x="4" y="9" width="16" height="11" rx="2" /><path d="M12 9v11M4 13h16" /></>),
}

function Icon({ name, size = 22 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="td-icon"
    >
      {PATHS[name]}
    </svg>
  )
}

// ── Page ───────────────────────────────────────────────────────────

export default function Home({ user }) {
  const [time, setTime] = useState(new Date())
  const [lat, setLat] = useState(6.5244)
  const [lng, setLng] = useState(3.3792)
  const [tzOffset, setTzOffset] = useState(1)
  const [nowTick, setNowTick] = useState(new Date())
  const [apiTimes, setApiTimes] = useState(null)

  const [history, setHistory] = useState([])
  const [statsHistory, setStatsHistory] = useState([])
  const [levelData, setLevelData] = useState(null)
  const [fullName, setFullName] = useState(null)
  const [statsLoading, setStatsLoading] = useState(true)

  const [continueStories, setContinueStories] = useState([])
  const [continueLoading, setContinueLoading] = useState(true)

  const { visible: reminderVisible, dismiss: dismissReminder } = useDailyReminderVisible()
  const [milestone, setMilestone] = useState(null)

  const [sharingCard, setSharingCard] = useState(false)
  const [shareError, setShareError] = useState(null)

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 30000)
    return () => clearInterval(interval)
  }, [])

  // One-second clock, only for the countdown bar.
  useEffect(() => {
    const t = setInterval(() => setNowTick(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude)
        setLng(pos.coords.longitude)
        setTzOffset(-new Date().getTimezoneOffset() / 60)
      },
      () => {}
    )
  }, [])

  // Live times from AlAdhan; falls back to the local calculation.
  useEffect(() => {
    let cancelled = false
    fetchAladhanTimings(new Date(), lat, lng)
      .then(result => { if (!cancelled) setApiTimes(result) })
      .catch(err => {
        console.error('Home: AlAdhan fetch failed, using local calculation:', err)
        if (!cancelled) setApiTimes(null)
      })
    return () => { cancelled = true }
  }, [lat, lng])

  useEffect(() => {
    if (!user) { setStatsLoading(false); return }
    const load = async () => {
      const [statsResult, recentResult, lvlResult, profileResult] = await Promise.allSettled([
        supabase.from('quiz_history').select('taken_at, percentage').eq('user_id', user.id),
        supabase.from('quiz_history').select('*').eq('user_id', user.id).order('taken_at', { ascending: false }).limit(3),
        supabase.from('user_levels').select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
      ])

      if (statsResult.status === 'fulfilled' && !statsResult.value.error) {
        setStatsHistory(statsResult.value.data || [])
      } else {
        console.error('Failed to load quiz stats history:', statsResult.reason || statsResult.value?.error)
      }
      if (recentResult.status === 'fulfilled' && !recentResult.value.error) {
        setHistory(recentResult.value.data || [])
      } else {
        console.error('Failed to load recent quiz activity:', recentResult.reason || recentResult.value?.error)
      }
      if (lvlResult.status === 'fulfilled' && !lvlResult.value.error) {
        setLevelData(lvlResult.value.data || null)
      } else {
        console.error('Failed to load user level:', lvlResult.reason || lvlResult.value?.error)
      }
      if (profileResult.status === 'fulfilled' && !profileResult.value.error) {
        setFullName(profileResult.value.data?.full_name || null)
      } else {
        console.error('Failed to load profile:', profileResult.reason || profileResult.value?.error)
      }
      setStatsLoading(false)
    }
    load()
  }, [user])

  useEffect(() => {
    if (!user) { setContinueLoading(false); return }
    const loadContinue = async () => {
      try {
        const { data, error } = await supabase
          .from('story_reading_progress')
          .select('story_id, progress_percent, completed, updated_at')
          .eq('user_id', user.id)
          .eq('completed', false)
          .gt('progress_percent', 0)
          .order('updated_at', { ascending: false })
          .limit(3)
        if (error) throw error
        setContinueStories(
          (data || [])
            .map(row => ({ ...row, story: STORIES.find(s => s.id === row.story_id) }))
            .filter(row => row.story)
        )
      } catch (err) {
        console.error('Failed to load continue-reading stories:', err)
        setContinueStories([])
      } finally {
        setContinueLoading(false)
      }
    }
    loadContinue()
  }, [user])

  // Streak: one shared implementation with the Streak History page.
  const { activeDateStrings } = useStreakActivityDates(user)
  const { streak, activeDates } = computeStreakFromDates(activeDateStrings)
  const displayName = fullName || user?.user_metadata?.full_name || null
  // First name, skipping leading titles like "Dr" or "Sheikh".
  const firstName = (() => {
    if (!displayName) return null
    const words = displayName.trim().split(/\s+/)
    const title = /^(dr|mr|mrs|ms|prof|engr|sheikh|shaykh|shaikh|ustadh|ustaadh|imam|alhaji|alhaja|hajia)\.?$/i
    let i = 0
    while (i < words.length - 1 && title.test(words[i])) i++
    return words[i]
  })()
  const currentLevel = levelData?.current_level || 'beginner'

  useEffect(() => {
    if (statsLoading) return
    const m = checkStreakMilestone(streak)
    if (m) setMilestone(m)
  }, [streak, statsLoading])

  // Prayer window
  const { currentPrayer, nextPrayer } = getPrayerStatus(time, lat, lng, tzOffset)
  const usingLiveApi = !!apiTimes
  const currentWindowMinutes = usingLiveApi
    ? (currentPrayer ? apiTimes[currentPrayer.key] : null)
    : (currentPrayer?.minutes ?? null)
  const nextWindowMinutes = usingLiveApi ? apiTimes[nextPrayer.key] : nextPrayer?.minutes
  const countdownTarget = buildTargetDate(nowTick, nextWindowMinutes)
  const countdownSeconds = countdownTarget ? Math.round((countdownTarget - nowTick) / 1000) : null
  const windowProgress = getWindowProgress(
    currentWindowMinutes,
    nextWindowMinutes,
    nowTick.getHours() * 60 + nowTick.getMinutes()
  )

  // Week strip + today's status
  const todayStr = new Date().toDateString()

  // Daily goal picked during onboarding (saved on this device).
  const GOAL_NAMES = { 5: 'Light', 10: 'Steady', 20: 'Serious', 30: 'Intensive' }
  let goalMinutes = 10
  try { goalMinutes = Number(localStorage.getItem('sual-daily-goal')) || 10 } catch { /* private mode */ }
  const goalLabel = `${GOAL_NAMES[goalMinutes] ? GOAL_NAMES[goalMinutes] + ', ' : ''}${goalMinutes} min a day`
  const weekStrip = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - (6 - i))
    return {
      label: d.toLocaleDateString('en-US', { weekday: 'narrow' }),
      isToday: i === 6,
      active: activeDates.has(d.toDateString()),
    }
  })
  const activeThisWeek = weekStrip.filter(d => d.active).length
  const quizToday = statsHistory.some(r => new Date(r.taken_at).toDateString() === todayStr)

  const primaryContinue = continueStories[0] || null
  const fastingTip = getFastingTip(time)
  const ayah = ayahForToday(time)
  const levelLabel = currentLevel.charAt(0).toUpperCase() + currentLevel.slice(1)

  const handleShareStreak = async () => {
    if (sharingCard || streak <= 0) return
    setSharingCard(true)
    setShareError(null)
    try {
      const blob = await generateStreakCard(streak)
      const file = new File([blob], 'sual-streak.png', { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'My Sual Streak', text: `${streak}-day streak on Sual` })
        } catch (shareErr) {
          if (shareErr?.name !== 'AbortError') throw shareErr
        }
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'sual-streak.png'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      }
    } catch (err) {
      console.error('Failed to generate/share streak card:', err)
      setShareError("Couldn't create your streak image. Please try again.")
    } finally {
      setSharingCard(false)
    }
  }

  const openMore = () => window.dispatchEvent(new Event('sual:open-more'))

  return (
    <div className="page-content home-page">
      {/* Header */}
      <header className="td-header">
        <div className="td-header-text">
          <p className="td-date">
            {time.toLocaleDateString('en-GB', { weekday: 'long' })} · <bdi dir="rtl">{toHijriString(time)}</bdi>
          </p>
          <h1 className="td-greeting">
            Assalamualaykum{firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
        <span className={`td-streak-chip${streak > 0 ? ' td-streak-chip--on' : ''}`}>
          <Icon name="flame" size={14} /> {streak}
        </span>
        <button className="td-round-btn" onClick={openMore} aria-label="All sections">
          <Icon name="menu" />
        </button>
      </header>

      {/* Next prayer */}
      {nextPrayer && (
        <Link to="/prayer-times" className="td-card td-prayer">
          <div className="td-row">
            <span className="td-tile td-tile--sky"><Icon name="moon" /></span>
            <div className="td-grow">
              <p className="td-title">{nextPrayer.en} in {formatRemaining(countdownSeconds)}</p>
              <p className="td-sub">
                {nextWindowMinutes != null ? minutesTo12h(nextWindowMinutes) : '--:--'}
                {currentPrayer && currentWindowMinutes != null
                  ? ` · ${currentPrayer.en} was at ${minutesTo12h(currentWindowMinutes)}`
                  : ''}
              </p>
            </div>
            <span className="td-muted"><Icon name="chev" size={20} /></span>
          </div>
          <div className="td-bar"><div className="td-bar-fill" style={{ width: `${windowProgress * 100}%` }} /></div>
        </Link>
      )}

      {/* Plan today */}
      <section className="td-card td-plan">
        <div className="td-row td-row--top">
          <div className="td-ring" role="img" aria-label={`${activeThisWeek} of 7 days active this week`}>
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="28.5" className="td-ring-track" />
              <circle
                cx="32" cy="32" r="28.5" className="td-ring-fill"
                strokeDasharray={`${(2 * Math.PI * 28.5 * activeThisWeek) / 7} ${2 * Math.PI * 28.5}`}
              />
            </svg>
            <span className="td-ring-label">{activeThisWeek}/7</span>
          </div>
          <div className="td-grow">
            <h2 className="td-card-title">Your plan today</h2>
            <p className="td-sub">
              {activeDates.has(todayStr)
                ? "Today counts toward your streak. Well done."
                : 'Finish one activity to count today toward your streak.'}
            </p>
            <p className="td-sub">Your goal: {goalLabel}</p>
          </div>
        </div>

        <div className="td-list">
          <Link to="/quiz" className="td-item">
            <span className="td-tile td-tile--sky td-tile--sm"><Icon name="quiz" size={20} /></span>
            <span className="td-grow">
              <span className="td-item-title">Take a quiz</span>
              <span className="td-item-sub">{levelLabel} level · 5 min</span>
            </span>
            {quizToday
              ? <span className="td-done" aria-label="Done today"><Icon name="check" size={14} /></span>
              : <span className="td-muted"><Icon name="chev" size={20} /></span>}
          </Link>
          <Link to="/flashcards" className="td-item">
            <span className="td-tile td-tile--mint td-tile--sm"><Icon name="cards" size={20} /></span>
            <span className="td-grow">
              <span className="td-item-title">Review flashcards</span>
              <span className="td-item-sub">Spaced repetition</span>
            </span>
            <span className="td-muted"><Icon name="chev" size={20} /></span>
          </Link>
          <Link to="/stories" className="td-item">
            <span className="td-tile td-tile--amber td-tile--sm"><Icon name="story" size={20} /></span>
            <span className="td-grow">
              <span className="td-item-title">
                {primaryContinue ? `Continue: ${primaryContinue.story.name}` : 'Read a story'}
              </span>
              <span className="td-item-sub">
                {primaryContinue ? `${primaryContinue.progress_percent}% done` : 'Stories of the Salaf'}
              </span>
            </span>
            <span className="td-muted"><Icon name="chev" size={20} /></span>
          </Link>
        </div>

        <Link to="/quiz" className="td-btn">Take a quiz</Link>
      </section>

      {/* Continue learning */}
      <Link to="/disciplines" className="td-card td-continue">
        <div className="td-row">
          <span className="td-tile td-tile--sky td-tile--lg"><Icon name="book" size={24} /></span>
          <div className="td-grow">
            <p className="td-eyebrow">Learn</p>
            <p className="td-title">{statsLoading ? 'Loading…' : `Continue your ${levelLabel.toLowerCase()} path`}</p>
          </div>
          <span className="td-muted"><Icon name="chev" size={20} /></span>
        </div>
      </Link>

      {/* Quick tiles */}
      <div className="td-two">
        <Link to="/flashcards" className="td-mini td-mini--mint">
          <Icon name="cards" />
          <span className="td-mini-big">Flashcards</span>
          <span className="td-mini-sub">Review what's due</span>
        </Link>
        <Link to="/hifdh" className="td-mini td-mini--amber">
          <Icon name="repeat" />
          <span className="td-mini-big">Hifdh</span>
          <span className="td-mini-sub">Memorize and review</span>
        </Link>
      </div>

      {/* Streak week */}
      <section className="td-card">
        <div className="td-row">
          <span className={`td-tile td-tile--amber${streak > 0 ? '' : ' td-tile--off'}`}><Icon name="flame" size={22} /></span>
          <div className="td-grow">
            <p className="td-title">{streak > 0 ? `${streak}-day streak` : 'No streak yet'}</p>
            <p className="td-sub">
              {streak > 0 ? 'Come back tomorrow to keep it going.' : 'Take a quiz or read a story today to start one.'}
            </p>
          </div>
          {streak > 0 && (
            <button className="td-pill-btn" onClick={handleShareStreak} disabled={sharingCard} aria-label="Share your streak">
              <Icon name="share" size={15} /> {sharingCard ? 'Preparing…' : 'Share'}
            </button>
          )}
        </div>
        {shareError && <p className="td-error">{shareError}</p>}
        <div className="td-week">
          {weekStrip.map((d, i) => (
            <div key={i} className="td-day">
              <span className={`td-dot${d.active ? ' td-dot--on' : ''}${d.isToday ? ' td-dot--today' : ''}`}>
                {d.active && <Icon name="check" size={13} />}
              </span>
              <span className="td-day-label">{d.label}</span>
            </div>
          ))}
        </div>
        <Link to="/streak-history" className="td-link">View streak history</Link>
      </section>

      {/* Fasting tip */}
      {fastingTip && (
        <div className="td-card td-tip">
          <span className="td-tile td-tile--amber td-tile--sm"><Icon name="lantern" size={20} /></span>
          <p className="td-tip-text">
            Consider fasting tomorrow. It's <strong>{fastingTip.dayName}</strong>. {fastingTip.blurb}
            <span className="td-tip-source"> ({fastingTip.source})</span>
          </p>
        </div>
      )}

      {/* Ayah of the day */}
      <section className="td-ayah">
        <p className="td-eyebrow">Ayah of the day</p>
        <p className="td-ayah-ar" lang="ar" dir="rtl">{ayah.ar}</p>
        <p className="td-ayah-en">{ayah.en}</p>
        <p className="td-ayah-ref">{ayah.ref}</p>
      </section>

      {/* Recent activity */}
      {history.length > 0 && (
        <section className="td-card">
          <div className="td-row">
            <h2 className="td-card-title td-grow">Recent results</h2>
            <Link to="/dashboard" className="td-link td-link--inline">See all</Link>
          </div>
          <div className="td-list">
            {history.map((q, i) => {
              const passed = q.percentage >= 70
              const when = new Date(q.taken_at)
              return (
                <div key={i} className="td-item td-item--static">
                  <span className={`td-score ${passed ? 'td-score--pass' : 'td-score--low'}`}>{q.score}</span>
                  <span className="td-grow">
                    <span className="td-item-title">{disciplineName(q.discipline)}</span>
                    <span className="td-item-sub">
                      {when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </span>
                  <span className="td-item-sub">{q.score}/{q.total}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Links */}
      <Link to="/profile" className="td-card td-linkrow">
        <span className="td-tile td-tile--sky td-tile--sm"><Icon name="gift" size={20} /></span>
        <span className="td-grow td-item-title">Refer and get free access to Spaces</span>
        <span className="td-muted"><Icon name="chev" size={20} /></span>
      </Link>
      <Link to="/leaderboard" className="td-card td-linkrow">
        <span className="td-tile td-tile--amber td-tile--sm"><Icon name="trophy" size={20} /></span>
        <span className="td-grow td-item-title">See how you rank on the leaderboard</span>
        <span className="td-muted"><Icon name="chev" size={20} /></span>
      </Link>

      <SpacesCTA user={user} variant="default" />

      {reminderVisible && <DailyReminder onDismiss={dismissReminder} firstName={firstName} />}
      {milestone && <MilestoneCelebration milestone={milestone} onDismiss={() => setMilestone(null)} />}
    </div>
  )
}
