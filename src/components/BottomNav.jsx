import React, { useState, useRef, useEffect } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import './BottomNav.css'
import './MobileTopBar.css'

const P = {
  today: (<><path d="M4 11l8-7 8 7v9H4z" /><path d="M10 20v-6h4v6" /></>),
  learn: <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13" />,
  practice: (<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /></>),
  spaces: (<><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></>),
  me: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>),

  // More-sheet icons
  disciplines: <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13" />,
  flashcards: (<><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h6" /></>),
  stories: (<><path d="M6 3h9l3 3v15H6z" /><path d="M9 11h6M9 15h6" /></>),
  duas: <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />,
  calendar: (<><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>),
  prayerTimes: (<><path d="M4 21v-8a8 8 0 0 1 16 0v8" /><path d="M2 21h20M12 3v4" /></>),
  womensFiqh: <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2 2 2 0-3-1-5 1-8z" />,
  qiwaamah: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  hifdh: (<><path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></>),
  journey: <path d="M6 20V10M12 20V4M18 20v-7" />,
  rewards: (<><circle cx="12" cy="12" r="8" /><path d="M12 8v8" /></>),
  zakaat: (<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>),
  newMuslim: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  arabicDictionary: <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13" />,
  graph: (<><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="6" r="2.2" /><circle cx="12" cy="18" r="2.2" /><path d="M6 6l6 12M18 6l-6 12M6 6h12" /></>),
  feedback: <path d="M4 5h16v11H9l-5 4z" />,
  flame: <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2 2 2 0-3-1-5 1-8z" />,
  marketplace: (<><path d="M4 8l1.5-4h13L20 8" /><path d="M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8z" /><path d="M9 12a3 3 0 0 0 6 0" /></>),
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
    >
      {P[name]}
    </svg>
  )
}

// The five always-visible tabs. `match` lists the route prefixes that
// keep a tab highlighted, so e.g. a lesson still lights up "Learn".
const TABS = [
  { to: '/', icon: 'today', label: 'Today', match: ['/prayer-times', '/calendar'] },
  { to: '/disciplines', icon: 'learn', label: 'Learn', match: ['/discipline', '/stories', '/fiqh', '/tawheed', '/duas', '/arabic-dictionary', '/seerah-class','/arabiyyah-class', '/hadeeth-class', '/tajweed-class'] },
  { to: '/practice', icon: 'practice', label: 'Practice', match: ['/quiz', '/flashcards', '/hifdh'] },
  { to: '/spaces', icon: 'spaces', label: 'Spaces', match: [] },
  { to: '/profile', icon: 'me', label: 'Me', match: ['/dashboard', '/rewards', '/streak-history', '/leaderboard'] },
]

// Everything else, in the "All sections" sheet (opened from the
// menu button in the top bar, on every page).
const MORE_ITEMS = [
  { to: '/disciplines', icon: 'disciplines', label: 'Disciplines' },
  { to: '/flashcards', icon: 'flashcards', label: 'Flashcards' },
  { to: '/stories', icon: 'stories', label: 'Stories' },
  { to: '/duas', icon: 'duas', label: 'Duas' },
  { to: '/calendar', icon: 'calendar', label: 'Calendar' },
  { to: '/prayer-times', icon: 'prayerTimes', label: 'Prayer Times' },
  { to: '/womens-fiqh', icon: 'womensFiqh', label: "Women's Fiqh" },
  { to: '/qiwaamah', icon: 'qiwaamah', label: 'Qiwaamah' },
  { to: '/spaces', icon: 'spaces', label: 'Spaces' },
  { to: '/hifdh', icon: 'hifdh', label: 'Hifdh' },
  { to: '/dashboard', icon: 'journey', label: 'Journey' },
  { to: '/rewards', icon: 'rewards', label: 'Rewards' },
  { to: '/zakaat', icon: 'zakaat', label: 'Everything Zakaat' },
  { to: '/new-muslim', icon: 'newMuslim', label: 'New Muslim Path' },
  { to: '/arabic-dictionary', icon: 'arabicDictionary', label: 'Arabic Dictionary' },
  { to: '/streak-history', icon: 'flame', label: 'Streak History' },
]

function isActive(tab, pathname) {
  if (tab.to === '/') {
    return pathname === '/' || tab.match.some(m => pathname.startsWith(m))
  }
  return pathname.startsWith(tab.to) || tab.match.some(m => pathname.startsWith(m))
}

// Arabic wordmark for the top bar, written as escapes so no editor or
// console can garble it.
const SUAL_AR = 'سُؤَال'

export default function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const firstItemRef = useRef(null)

  const goTo = (path) => {
    setMoreOpen(false)
    navigate(path)
  }

  // Other menu buttons can still open the sheet via this event.
  useEffect(() => {
    const open = () => setMoreOpen(true)
    window.addEventListener('sual:open-more', open)
    return () => window.removeEventListener('sual:open-more', open)
  }, [])

  // Accessibility: move focus into the sheet when it opens; Escape closes it.
  useEffect(() => {
    if (moreOpen && firstItemRef.current) firstItemRef.current.focus()
  }, [moreOpen])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && moreOpen) setMoreOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [moreOpen])

  return (
    <>
      <header className="mtb">
        <button
          type="button"
          className="mtb-menu"
          onClick={() => setMoreOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <span className="mtb-logo arabic" aria-hidden="true">{SUAL_AR}</span>
      </header>
      {moreOpen && (
        <div className="bottom-nav-overlay" onClick={() => setMoreOpen(false)} role="presentation">
          <div
            className="bottom-nav-sheet"
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-sheet-title"
          >
            <div className="bottom-nav-sheet-handle" aria-hidden="true" />
            <p className="bottom-nav-sheet-title" id="more-sheet-title">All sections</p>
            <div className="bottom-nav-sheet-grid">
              {MORE_ITEMS.map((item, i) => (
                <button
                  key={item.label}
                  ref={i === 0 ? firstItemRef : null}
                  className="bottom-nav-sheet-item"
                  onClick={() => goTo(item.to)}
                >
                  <span className="bottom-nav-sheet-icon" aria-hidden="true"><Icon name={item.icon} /></span>
                  <span className="bottom-nav-sheet-label">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Primary">
        {TABS.map(tab => {
          const active = isActive(tab, pathname)
          return (
            <NavLink
              key={tab.label}
              to={tab.to}
              className={`bottom-nav-card${active ? ' bottom-nav-card--active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-nav-pill" aria-hidden="true"><Icon name={tab.icon} /></span>
              <span className="bottom-nav-label">{tab.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </>
  )
}
