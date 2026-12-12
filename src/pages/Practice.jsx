import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { DISCIPLINES } from '../data/knowledge.js'
import { FLASHCARD_DECKS } from '../data/flashcards.js'
import { storageKey, loadProgress, isDue } from '../lib/spacedRepetition.js'
import { getSavedDeck } from '../lib/savedCards.js'
import { countHifdhDue } from '../lib/hifdhDue.js'
import './Practice.css'

const STORAGE_PREFIX = 'sual-flashcards'

function disciplineName(id) {
  if (id === 'mixed') return 'All Disciplines (Mixed)'
  const d = DISCIPLINES.find(x => x.id === id)
  return d?.name || id
}

function whenLabel(iso) {
  const d = new Date(iso)
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

const Icon = ({ children }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

export default function Practice({ user }) {
  const [history, setHistory] = useState([])
  const [hifdhDue, setHifdhDue] = useState(0)

  useEffect(() => {
    let cancelled = false
    countHifdhDue(user)
      .then(n => { if (!cancelled) setHifdhDue(n) })
      .catch(err => console.error('Failed to count Hifdh reviews:', err))
    return () => { cancelled = true }
  }, [user])

  // Same source the Today page reads for its recent results.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    supabase
      .from('quiz_history')
      .select('*')
      .eq('user_id', user.id)
      .order('taken_at', { ascending: false })
      .limit(3)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Failed to load recent quiz results:', error)
        else setHistory(data || [])
      })
    return () => { cancelled = true }
  }, [user])

  const flashDue = useMemo(() => {
    let n = 0
    const saved = getSavedDeck()
    const decks = saved ? [...FLASHCARD_DECKS, saved] : FLASHCARD_DECKS
    decks.forEach(deck => {
      const p = loadProgress(storageKey(STORAGE_PREFIX, deck.id))
      n += deck.cards.filter(c => isDue(p[c.id])).length
    })
    return n
  }, [])

  const totalDue = flashDue + hifdhDue
  const minutes = Math.max(1, Math.round(flashDue / 10 + hifdhDue / 2))
  const parts = [
    flashDue > 0 ? `${flashDue} flashcard${flashDue === 1 ? '' : 's'}` : null,
    hifdhDue > 0 ? `${hifdhDue} hifdh item${hifdhDue === 1 ? '' : 's'}` : null,
  ].filter(Boolean)
  const startTo = flashDue > 0 ? '/flashcards' : hifdhDue > 0 ? '/hifdh' : '/quiz'

  return (
    <div className="page-content pr-page">
      <h1 className="pr-heading">Practice</h1>

      <section className="pr-hero">
        <p className="pr-hero-label">DAILY REVIEW</p>
        <p className="pr-hero-due">{totalDue} {totalDue === 1 ? 'item' : 'items'} due</p>
        <p className="pr-hero-sub">
          {totalDue > 0 ? `${parts.join(' and ')} ready for review. About ${minutes} minute${minutes === 1 ? '' : 's'}.` : 'Nothing due right now. Try a quiz to keep your streak going.'}
        </p>
        <Link to={startTo} className="pr-hero-btn">
          Start session
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      </section>

      <div className="pr-tiles">
        <Link to="/quiz" className="pr-tile">
          <span className="pr-tile-icon pr-tile-icon--sky"><Icon><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /></Icon></span>
          <span className="pr-tile-text"><span className="pr-tile-title">Quiz</span><span className="pr-tile-sub">Pick a discipline and level</span></span>
        </Link>
        <Link to="/flashcards" className="pr-tile">
          <span className="pr-tile-icon pr-tile-icon--mint"><Icon><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 12h6" /></Icon></span>
          <span className="pr-tile-text"><span className="pr-tile-title">Flashcards</span><span className="pr-tile-sub">Spaced repetition for terms</span></span>
          {flashDue > 0 && <span className="pr-pill pr-pill--mint">{flashDue} due</span>}
        </Link>
        <Link to="/hifdh" className="pr-tile">
          <span className="pr-tile-icon pr-tile-icon--amber"><Icon><path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></Icon></span>
          <span className="pr-tile-text"><span className="pr-tile-title">Hifdh</span><span className="pr-tile-sub">Memorize and review</span></span>
          {hifdhDue > 0 && <span className="pr-pill pr-pill--amber">{hifdhDue} due</span>}
        </Link>
      </div>

      {history.length > 0 && (
        <section className="pr-card">
          <div className="pr-card-head">
            <h2 className="pr-card-title">Recent results</h2>
            <Link to="/dashboard" className="pr-link">See all</Link>
          </div>
          <div className="pr-results">
            {history.map((q, i) => {
              const passed = q.percentage >= 70
              return (
                <div key={i} className="pr-result">
                  <span className={`pr-score ${passed ? 'pr-score--pass' : 'pr-score--low'}`}>{q.score}</span>
                  <span className="pr-result-text">
                    <span className="pr-result-title">{disciplineName(q.discipline)}</span>
                    <span className="pr-result-sub">{whenLabel(q.taken_at)}</span>
                  </span>
                  <span className="pr-result-sub">{q.score}/{q.total}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
