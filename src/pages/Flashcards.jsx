import React, { useState, useMemo } from 'react'
import { FLASHCARD_DECKS as BUILT_IN_DECKS } from '../data/flashcards.js'
import { getSavedDeck } from '../lib/savedCards.js'
import {
  storageKey,
  loadProgress,
  saveProgress,
  isDue,
  rateBox,
  intervalLabel,
} from '../lib/spacedRepetition.js'
import './Flashcards.css'

const STORAGE_PREFIX = 'sual-flashcards'
const DECK_TONES = ['sky', 'mint', 'amber', 'lilac', 'rose', 'teal']

export default function Flashcards() {
  const [selectedDeck, setSelectedDeck] = useState(null)
  const [mode, setMode] = useState(null)          // 'browse' | 'review'
  const [sessionCards, setSessionCards] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [completed, setCompleted] = useState([])
  const [progress, setProgress] = useState({})
  const [reviewedCount, setReviewedCount] = useState(0)
  const [reviewFinished, setReviewFinished] = useState(false)

  // Built-in decks plus "My cards" (questions saved from quizzes), refreshed
  // whenever we come back to the deck list.
  const FLASHCARD_DECKS = useMemo(() => {
    const saved = getSavedDeck()
    return saved ? [...BUILT_IN_DECKS, saved] : BUILT_IN_DECKS
  }, [selectedDeck])

  // Recomputed each render on the deck list so due counts stay fresh
  // when coming back from a session.
  const dueCounts = useMemo(() => {
    const counts = {}
    FLASHCARD_DECKS.forEach(deck => {
      const p = loadProgress(storageKey(STORAGE_PREFIX, deck.id))
      counts[deck.id] = deck.cards.filter(c => isDue(p[c.id])).length
    })
    return counts
  }, [selectedDeck]) // recompute whenever we return to the deck list

  const totalDue = Object.values(dueCounts).reduce((a, b) => a + b, 0)
  const totalCards = FLASHCARD_DECKS.reduce((a, d) => a + d.cards.length, 0)
  const firstDueDeck = FLASHCARD_DECKS.find(d => (dueCounts[d.id] || 0) > 0)

  const startDeck = (deck, chosenMode) => {
    const key = storageKey(STORAGE_PREFIX, deck.id)
    const p = loadProgress(key)
    setProgress(p)
    setSelectedDeck(deck)
    setMode(chosenMode)
    setSessionCards(chosenMode === 'review' ? deck.cards.filter(c => isDue(p[c.id])) : deck.cards)
    setCurrentIdx(0)
    setFlipped(false)
    setCompleted([])
    setReviewedCount(0)
    setReviewFinished(false)
  }

  const backToDecks = () => {
    setSelectedDeck(null)
    setMode(null)
    setSessionCards([])
  }

  // ---- Browse mode controls (unchanged behavior) ----
  const next = () => {
    if (currentIdx + 1 >= sessionCards.length) {
      backToDecks()
      return
    }
    setCompleted(prev => [...prev, currentIdx])
    setCurrentIdx(i => i + 1)
    setFlipped(false)
  }

  const prev = () => {
    if (currentIdx === 0) return
    setCurrentIdx(i => i - 1)
    setFlipped(false)
  }

  const restart = () => {
    setCurrentIdx(0)
    setFlipped(false)
    setCompleted([])
  }

  // ---- Review mode: mark the card, advance its Leitner box, move on ----
  const markCard = (rating) => {
    const card = sessionCards[currentIdx]
    const key = storageKey(STORAGE_PREFIX, selectedDeck.id)
    const updated = rateBox(progress, card.id, rating)
    saveProgress(key, updated)
    setProgress(updated)
    setReviewedCount(c => c + 1)

    if (currentIdx + 1 >= sessionCards.length) {
      setReviewFinished(true)
    } else {
      setCurrentIdx(i => i + 1)
      setFlipped(false)
    }
  }

  // ---- DECK SELECTION ----
  if (!selectedDeck) {
    return (
      <div className="page-content flashcards-page">
        <h1 className="page-title">Flashcards</h1>
        <p className="page-subtitle">بِطَاقَات — Select a deck and drill your Islamic vocabulary</p>

        <div className="fc-hero">
          <p className="fc-hero-label">Today's review</p>
          <p className="fc-hero-due">{totalDue} {totalDue === 1 ? 'card' : 'cards'} due</p>
          <p className="fc-hero-meta">{totalCards} cards across {FLASHCARD_DECKS.length} decks</p>
          {firstDueDeck && (
            <button className="fc-hero-btn" onClick={() => startDeck(firstDueDeck, 'review')}>
              Start review
            </button>
          )}
        </div>

        <div className="fc-decks-grid">
          {FLASHCARD_DECKS.map((deck, di) => {
            const due = dueCounts[deck.id] || 0
            return (
              <div key={deck.id} className={`fc-deck-card fc-tone--${DECK_TONES[di % DECK_TONES.length]} card`}>
                <span className="fc-deck-icon">{deck.icon}</span>
                <div className="fc-deck-info">
                  <h3 className="fc-deck-name">{deck.name}</h3>
                  <p className="fc-deck-arabic arabic">{deck.arabicName}</p>
                  <p className="fc-deck-count">{deck.cards.length} cards · {due} due</p>
                </div>
                <div className="fc-deck-actions">
                  <button
                    className="btn btn-ghost fc-deck-action"
                    onClick={() => startDeck(deck, 'browse')}
                    data-a11y-label={`Browse all ${deck.cards.length} cards in ${deck.name}`}
                  >
                    Browse All
                  </button>
                  <button
                    className="btn btn-primary fc-deck-action"
                    onClick={() => startDeck(deck, 'review')}
                    disabled={due === 0}
                    data-a11y-label={due > 0 ? `Review ${due} due cards in ${deck.name}` : `Nothing due in ${deck.name}`}
                  >
                    Review Due{due > 0 ? ` (${due})` : ''}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // ---- REVIEW SESSION FINISHED ----
  if (mode === 'review' && reviewFinished) {
    return (
      <div className="page-content flashcards-page">
        <h1 className="page-title">{selectedDeck.name} Review</h1>
        <div className="fc-done card" data-a11y-label={`Review complete. ${reviewedCount} card${reviewedCount !== 1 ? 's' : ''} reviewed.`}>
          <div className="fc-done-icon">✓</div>
          <h2 className="fc-done-title">Review complete</h2>
          <p className="fc-done-score">{reviewedCount} card{reviewedCount !== 1 ? 's' : ''} reviewed</p>
          <p className="fc-done-note">
            Cards you marked "Still learning" will come back sooner. Strong cards return after a longer gap.
          </p>
          <button className="btn btn-primary" onClick={backToDecks}>Back to Decks</button>
        </div>
      </div>
    )
  }

  // ---- Nothing due when Review was somehow opened with zero cards ----
  if (mode === 'review' && sessionCards.length === 0) {
    return (
      <div className="page-content flashcards-page">
        <button className="fc-back" onClick={backToDecks}>← Back to decks</button>
        <div className="fc-done card">
          <p>Nothing due in {selectedDeck.name} right now. Come back later, or Browse All to study ahead of schedule.</p>
        </div>
      </div>
    )
  }

  // ---- ACTIVE CARD (both modes share the flip card itself) ----
  const card = sessionCards[currentIdx]
  const progressPct = (currentIdx / sessionCards.length) * 100
  const isLast = currentIdx + 1 >= sessionCards.length

  // The flip card is the core interaction on this page and isn't a
  // native button, so — same as everywhere else — it's silent to
  // touch-explore without an explicit label. This one changes with
  // `flipped`, so a first tap always announces whichever face is
  // currently showing, and a second tap on the same face flips it
  // (the real onClick), at which point the NEXT first tap announces
  // the new face. That double-tap-to-flip rhythm mirrors exactly how
  // this card already works visually for a sighted user tapping it.
  const cardSpokenLabel = flipped
    ? `Definition: ${card.back}`
    : `Term: ${card.frontTranslit}. Tap again to reveal the definition.`

  const left = sessionCards.length - currentIdx

  return (
    <div className="page-content flashcards-page">
      {/* Header */}
      <div className="fc-header">
        <button className="fc-close" onClick={backToDecks} aria-label="Close" data-a11y-label="Close and go back to decks">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <span className="fc-deck-pill">{selectedDeck.name}{mode === 'browse' ? ' · Browse' : ''}</span>
        <span className="fc-header-space" />
        <span className="fc-left">{mode === 'review' ? `${left} left` : `${currentIdx + 1} / ${sessionCards.length}`}</span>
      </div>

      {/* Progress */}
      <div className="fc-progress">
        <div className="fc-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Card */}
      <div
        className="fc-study-card"
        role="button"
        tabIndex={0}
        onClick={() => setFlipped(f => !f)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFlipped(f => !f) } }}
        data-a11y-label={cardSpokenLabel}
      >
        <div className="fc-study-label">{card.kind === 'question' ? 'QUESTION' : 'TERM'}</div>
        {card.kind === 'question' ? (
          <div className="fc-study-question">{card.front}</div>
        ) : (
          <div className="fc-study-arabic" lang="ar" dir="rtl">{card.front}</div>
        )}
        {card.frontTranslit && <div className="fc-study-translit">{card.frontTranslit}</div>}
        {flipped ? (
          <>
            <div className="fc-study-rule" />
            <div className="fc-study-label">{card.kind === 'question' ? 'ANSWER' : 'MEANING'}</div>
            <div className="fc-study-meaning">{card.back}</div>
          </>
        ) : (
          <p className="fc-study-tap">Tap to reveal the meaning</p>
        )}
      </div>

      {/* Controls */}
      {mode === 'review' ? (
        flipped ? (
          <>
            <p className="fc-rate-prompt">How well did you remember it?</p>
            <div className="fc-rate-row">
              {[
                ['again', 'Again'],
                ['hard', 'Hard'],
                ['good', 'Good'],
                ['easy', 'Easy'],
              ].map(([rating, name]) => (
                <button
                  key={rating}
                  className={`fc-rate fc-rate--${rating}`}
                  onClick={() => markCard(rating)}
                  data-a11y-label={`${name}. Comes back in ${intervalLabel(progress, card.id, rating)}`}
                >
                  <span className="fc-rate-name">{name}</span>
                  <span className="fc-rate-sub">{intervalLabel(progress, card.id, rating)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="fc-rate-prompt">Tap the card, then judge yourself honestly.</p>
        )
      ) : (
        <div className="fc-controls">
          <button className="btn btn-ghost" onClick={prev} disabled={currentIdx === 0}>
            Prev
          </button>
          <button className="btn btn-ghost" onClick={restart}>
            Restart
          </button>
          <button className="btn btn-primary" onClick={next}>
            {isLast ? 'Finish' : 'Next'}
          </button>
        </div>
      )}

      {/* Completed dots (browse mode only — review mode has no notion
          of "completed vs remaining" beyond the progress bar) */}
      {mode === 'browse' && (
        <div className="fc-dots">
          {sessionCards.map((_, i) => (
            <span
              key={i}
              className={`fc-dot ${i === currentIdx ? 'fc-dot--active' : ''} ${completed.includes(i) ? 'fc-dot--done' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}

