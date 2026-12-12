import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { DISCIPLINES, QUIZ_QUESTIONS, BEGINNER_DISCIPLINE_IDS } from '../data/knowledge.js'
import { useSearchParams, Link } from 'react-router-dom'
import { DISCIPLINE_ICONS } from '../components/disciplineIcons.jsx'
import { supabase } from '../lib/supabase.js'
import { useAccessibility } from '../accessibility/AccessibilityContext.jsx'
import { copyText } from '../lib/copyText.js'
import { cardIdFor, isCardSaved, toggleSavedCard } from '../lib/savedCards.js'
import { useStreakActivityDates, computeStreakFromDates } from '../lib/streakActivity.js'
import './Quiz.css'
import {
  INTERMEDIATE_QUIZ,
  INTERMEDIATE_SEERAH_QUIZ,
  INTERMEDIATE_ARABIYYAH_QUIZ,
  INTERMEDIATE_USUL_QUIZ,
  INTERMEDIATE_SARF_QUIZ,
  INTERMEDIATE_NAHW_QUIZ,
  INTERMEDIATE_TAFSEER_QUIZ,
  INTERMEDIATE_TAJWEED_QUIZ,
} from '../data/knowledge_intermediate.js'

import {
  ADVANCED_FIQH_QUIZ,
  ADVANCED_SEERAH_QUIZ,
  ADVANCED_ARABIYYAH_QUIZ,
  ADVANCED_USUL_QUIZ,
  ADVANCED_SARF_QUIZ,
  ADVANCED_NAHW_QUIZ,
  ADVANCED_TAFSEER_QUIZ,
} from '../data/knowledge_advanced.js'

const ICONS = {
  mixed: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="16 3 21 3 21 8" />
      <line x1="4" y1="20" x2="21" y2="3" />
      <polyline points="21 16 21 21 16 21" />
      <line x1="15" y1="15" x2="21" y2="21" />
      <line x1="4" y1="4" x2="9" y2="9" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  cross: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  target: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="20" x2="12" y2="10" />
      <line x1="18" y1="20" x2="18" y2="4" />
      <line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  ),
  sparkle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
    </svg>
  ),
  coin: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9 9.5a2.5 2.5 0 0 1 2.5-1.5h1a2 2 0 0 1 0 4h-1a2 2 0 0 0 0 4h1a2.5 2.5 0 0 0 2.5-1.5" />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
}

const IconInline = ({ name }) => <span className="icon-inline">{ICONS[name]}</span>

const INTERMEDIATE_QUIZ_ALL = {
  // NOTE: INTERMEDIATE_QUIZ is exported as `{ fiqh: [...] }`, not a flat
  // array like every other intermediate discipline export. Using it
  // directly here made INTERMEDIATE_QUIZ_ALL.fiqh resolve to that whole
  // object instead of an array, so buildQuizPool's pool.sort() crashed
  // for Fiqh + Intermediate specifically. Unwrap .fiqh to match the flat
  // shape everything else uses.
  fiqh:      INTERMEDIATE_QUIZ.fiqh || [],
  seerah:    INTERMEDIATE_SEERAH_QUIZ || [],
  arabiyyah: INTERMEDIATE_ARABIYYAH_QUIZ || [],
  usul:      INTERMEDIATE_USUL_QUIZ || [],
  sarf:      INTERMEDIATE_SARF_QUIZ || [],
  nahw:      INTERMEDIATE_NAHW_QUIZ || [],
  tafseer:   INTERMEDIATE_TAFSEER_QUIZ || [],
  tajweed:   INTERMEDIATE_TAJWEED_QUIZ || [],
}

const ADVANCED_QUIZ_ALL = {
  fiqh:      ADVANCED_FIQH_QUIZ || [],
  seerah:    ADVANCED_SEERAH_QUIZ || [],
  arabiyyah: ADVANCED_ARABIYYAH_QUIZ || [],
  usul:      ADVANCED_USUL_QUIZ || [],
  sarf:      ADVANCED_SARF_QUIZ || [],
  nahw:      ADVANCED_NAHW_QUIZ || [],
  tafseer:   ADVANCED_TAFSEER_QUIZ || [],
}

const LEVEL_ORDER = ['beginner', 'intermediate', 'advanced']

const saveProgress = (quizKey, state) => {
  try {
    localStorage.setItem(`sual-quiz-progress-${quizKey}`, JSON.stringify({
      ...state, savedAt: Date.now(),
    }))
  } catch {}
}

const loadSavedProgress = (quizKey) => {
  try {
    const raw = localStorage.getItem(`sual-quiz-progress-${quizKey}`)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (Date.now() - saved.savedAt > 6 * 60 * 60 * 1000) return null
    return saved
  } catch {
    return null
  }
}

const ACTIVE_QUIZ_KEY = 'sual-quiz-active'

function formatTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const clearProgress = (quizKey) => {
  try {
    localStorage.removeItem(`sual-quiz-progress-${quizKey}`)
    localStorage.removeItem(ACTIVE_QUIZ_KEY)
  } catch {}
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function createPositionCycler(size) {
  let queue = []
  return function next() {
    if (queue.length === 0) {
      queue = shuffle(Array.from({ length: size }, (_, i) => i))
    }
    return queue.pop()
  }
}

function randomizeQuestionOptions(q, position) {
  const correctText = q.options[q.correct]
  const others = q.options.filter((_, i) => i !== q.correct)
  const shuffledOthers = shuffle(others)
  const options = new Array(q.options.length)
  options[position] = correctText
  let d = 0
  for (let i = 0; i < options.length; i++) {
    if (i === position) continue
    options[i] = shuffledOthers[d]
    d++
  }
  return { ...q, options, correct: position }
}

function randomizeSession(questions) {
  const cyclers = {}
  return questions.map(q => {
    const size = q.options.length
    if (!cyclers[size]) cyclers[size] = createPositionCycler(size)
    const position = cyclers[size]()
    return randomizeQuestionOptions(q, position)
  })
}

function buildQuizPool(disciplineId, level = 'beginner') {
  const beginner     = QUIZ_QUESTIONS
  const intermediate = INTERMEDIATE_QUIZ_ALL
  const advanced     = ADVANCED_QUIZ_ALL

  // Every question is tagged with its discipline, so a mixed quiz can show
  // a per-topic breakdown at the end.
  const tag = (list, id) => (Array.isArray(list) ? list.map(q => ({ ...q, discipline: q.discipline || id })) : [])
  const source = level === 'advanced' ? advanced : level === 'intermediate' ? intermediate : beginner
  const pool = disciplineId && disciplineId !== 'mixed'
    ? tag(source[disciplineId], disciplineId)
    : Object.entries(source).flatMap(([id, list]) => tag(list, id))

  // FIX: some discipline/level combinations resolve to a truthy but
  // non-array value (a data-shape mismatch in one of the imported
  // quiz files, not something this function can control) — calling
  // .sort() on that threw "pool.sort is not a function" and crashed
  // the whole component with no error boundary, leaving a blank page
  // that only a full reload could recover from. Every caller
  // (beginQuizWith AND nextQuizSuggestions' filter check) goes
  // through this one function, so guarding here protects both call
  // sites at once. A bad shape now degrades to the existing "no
  // questions available" handling instead of crashing.
  const safePool = Array.isArray(pool) ? pool : []
  return safePool.sort(() => Math.random() - 0.5)
}

export default function Quiz({ user, userLevel = 'beginner' }) {
  const { announce } = useAccessibility()
  const [searchParams] = useSearchParams()
  const preselect = searchParams.get('discipline') || 'mixed'

  const [selectedDiscipline, setSelectedDiscipline] = useState(preselect)
  const [selectedLevel,      setSelectedLevel]      = useState(userLevel)
  const [phase,              setPhase]              = useState('select')
  const [questions,          setQuestions]          = useState([])
  const [currentIdx,         setCurrentIdx]         = useState(0)
  const [chosen,             setChosen]             = useState(null)
  const [revealed,           setRevealed]           = useState(false)
  const [score,              setScore]              = useState(0)
  const [answers,            setAnswers]            = useState([])
  const [unlockMsg,          setUnlockMsg]          = useState(null)

  const [coinsEarned, setCoinsEarned] = useState(0)
  const [merchCodeUnlocked, setMerchCodeUnlocked] = useState(null)

  const [saveError, setSaveError] = useState(null)
  const [retryingSave, setRetryingSave] = useState(false)

  const [noQuestionsMsg, setNoQuestionsMsg] = useState(null)
  const [savedProgress,  setSavedProgress]  = useState(null)
  const [showReview,     setShowReview]     = useState(false)
  const [elapsedMs,      setElapsedMs]      = useState(0)
  const [speaking,       setSpeaking]       = useState(false)
  const [savedTick,      setSavedTick]      = useState(0) // re-reads the saved-cards store after a toggle
  const [shareNote,      setShareNote]      = useState('')
  const timer = useRef({ start: Date.now(), base: 0 })
  const { activeDateStrings } = useStreakActivityDates(user)

  useEffect(() => {
    if (phase !== 'select') return
    const quizKey = `${selectedDiscipline}-${selectedLevel}`
    setSavedProgress(loadSavedProgress(quizKey))
  }, [phase, selectedDiscipline, selectedLevel])

  useEffect(() => {
    if (phase !== 'active' || questions.length === 0) return
    const quizKey = `${selectedDiscipline}-${selectedLevel}`
    saveProgress(quizKey, {
      questionIndex: currentIdx, answers, questions, score, chosen, revealed,
      elapsedMs: timer.current.base + (Date.now() - timer.current.start),
    })
    // Remember which quiz is in flight, so a page refresh (pull-to-refresh,
    // the OS reclaiming the tab) drops the person back into it.
    try {
      localStorage.setItem(ACTIVE_QUIZ_KEY, JSON.stringify({ discipline: selectedDiscipline, level: selectedLevel }))
    } catch {}
  }, [phase, currentIdx, answers, score, chosen, revealed, questions, selectedDiscipline, selectedLevel])

  // On a fresh load with no explicit ?discipline link, pick the quiz back up
  // where it was left instead of landing on the select screen.
  useEffect(() => {
    if (searchParams.get('discipline')) return
    try {
      const active = JSON.parse(localStorage.getItem(ACTIVE_QUIZ_KEY) || 'null')
      if (!active?.discipline || !active?.level) return
      const saved = loadSavedProgress(`${active.discipline}-${active.level}`)
      if (!saved || !Array.isArray(saved.questions) || saved.questions.length === 0) {
        localStorage.removeItem(ACTIVE_QUIZ_KEY)
        return
      }
      setSelectedDiscipline(active.discipline)
      setSelectedLevel(active.level)
      setQuestions(saved.questions)
      setCurrentIdx(saved.questionIndex)
      setAnswers(saved.answers)
      setScore(saved.score)
      setChosen(saved.chosen)
      setRevealed(saved.revealed)
      timer.current = { start: Date.now(), base: saved.elapsedMs || 0 }
      setPhase('active')
    } catch {}
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const beginQuizWith = useCallback((disciplineId, level) => {
    const pool = buildQuizPool(disciplineId, level)
    if (pool.length === 0) {
      setSelectedDiscipline(disciplineId)
      setSelectedLevel(level)
      setNoQuestionsMsg(
        `No questions available yet for this discipline at ${level} level. Try a different level or discipline.`
      )
      setPhase('select')
      return
    }
    setNoQuestionsMsg(null)
    setSelectedDiscipline(disciplineId)
    setSelectedLevel(level)
    const picked = pool.slice(0, Math.min(10, pool.length))
    const shuffled = randomizeSession(picked)
    setQuestions(shuffled)
    setCurrentIdx(0)
    setScore(0)
    setAnswers([])
    setChosen(null)
    setRevealed(false)
    setUnlockMsg(null)
    setCoinsEarned(0)
    setMerchCodeUnlocked(null)
    setSaveError(null)
    setShowReview(false)
    timer.current = { start: Date.now(), base: 0 }
    setPhase('active')
  }, [])

  const startQuiz = useCallback(() => {
    beginQuizWith(selectedDiscipline, selectedLevel)
  }, [selectedDiscipline, selectedLevel, beginQuizWith])

  const resumeQuiz = useCallback(() => {
    if (!savedProgress) return
    setQuestions(savedProgress.questions)
    setCurrentIdx(savedProgress.questionIndex)
    setAnswers(savedProgress.answers)
    setScore(savedProgress.score)
    setChosen(savedProgress.chosen)
    setRevealed(savedProgress.revealed)
    timer.current = { start: Date.now(), base: savedProgress.elapsedMs || 0 }
    setUnlockMsg(null)
    setNoQuestionsMsg(null)
    setPhase('active')
  }, [savedProgress])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined
    window.speechSynthesis.cancel()
    setSpeaking(false)
    return () => window.speechSynthesis.cancel()
  }, [currentIdx, phase])

  // X on the question screen: back to the picker. The attempt stays saved,
  // so the picker offers Resume; the auto-resume pointer is cleared so a
  // refresh does not drag the person back in against their will.
  const closeQuiz = () => {
    try { localStorage.removeItem(ACTIVE_QUIZ_KEY) } catch {}
    setPhase('select')
  }

  const speechAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window

  const toggleListen = (q) => {
    if (!speechAvailable) return
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    const text = `${q.question}. The answer: ${q.options[q.correct]}. ${q.explanation || ''}`
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = 'en-US'
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    window.speechSynthesis.speak(utter)
    setSpeaking(true)
  }

  const cardFor = (q) => ({
    id: cardIdFor(q.question),
    front: q.question,
    frontTranslit: '',
    back: `${q.options[q.correct]}${q.explanation ? `. ${q.explanation}` : ''}`,
  })

  const toggleSave = (q) => {
    toggleSavedCard(cardFor(q))
    setSavedTick(t => t + 1)
  }

  const shareResult = async (label) => {
    const text = `I scored ${score}/${questions.length} on a ${label} quiz on Sual.`
    const url = 'https://app.usesual.com'
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Sual quiz', text, url })
        return
      }
    } catch (err) {
      if (err?.name === 'AbortError') return
    }
    const ok = await copyText(`${text} ${url}`)
    setShareNote(ok ? 'Copied to your clipboard.' : 'Could not copy. Please share it manually.')
    setTimeout(() => setShareNote(''), 2500)
  }

  const discardSavedProgress = useCallback(() => {
    const quizKey = `${selectedDiscipline}-${selectedLevel}`
    clearProgress(quizKey)
    setSavedProgress(null)
  }, [selectedDiscipline, selectedLevel])

  const saveScore = async (finalScore, total) => {
    if (!user) return false
    const percentage = Math.round((finalScore / total) * 100)
    setSaveError(null)

    let beforeBalance = 0
    let hadCodeBefore = false
    try {
      const { data } = await supabase.rpc('get_my_coins_and_code')
      const row = Array.isArray(data) ? data[0] : data
      beforeBalance = row?.balance || 0
      hadCodeBefore = !!row?.merch_code
    } catch (err) {
      console.error('Failed to snapshot coin balance:', err)
    }

    const { error: insertError } = await supabase.from('quiz_history').insert({
      user_id:    user.id,
      discipline: selectedDiscipline,
      score:      finalScore,
      total,
      percentage,
    })

    if (insertError) {
      console.error('Failed to save score:', insertError)
      setSaveError(insertError.message || 'Your score could not be saved. Please try again.')
      return false
    }

    try {
      const { data } = await supabase.rpc('get_my_coins_and_code')
      const row = Array.isArray(data) ? data[0] : data
      const afterBalance = row?.balance || 0
      setCoinsEarned(Math.max(0, afterBalance - beforeBalance))
      if (row?.merch_code && !hadCodeBefore) {
        setMerchCodeUnlocked(row.merch_code)
      }
    } catch (err) {
      console.error('Failed to load updated coin balance:', err)
    }

    try {
      const { data: history } = await supabase
        .from('quiz_history')
        .select('percentage')
        .eq('user_id', user.id)
        .eq('discipline', selectedDiscipline)
        .order('taken_at', { ascending: false })
        .limit(5)

      if (!history || history.length < 1) return true

      const avg = history.reduce((sum, r) => sum + r.percentage, 0) / history.length
      if (avg < 70) return true

      const { data: levelData } = await supabase
        .from('user_levels')
        .select('*')
        .eq('user_id', user.id)
        .single()

      if (!levelData) return true

      const currentIdx = LEVEL_ORDER.indexOf(levelData.current_level)
      if (currentIdx >= LEVEL_ORDER.length - 1) return true

      const nextLevel = LEVEL_ORDER[currentIdx + 1]

      await supabase
        .from('user_levels')
        .update({ current_level: nextLevel, level_selected: true })
        .eq('user_id', user.id)

      setUnlockMsg(
        `You've unlocked ${nextLevel.charAt(0).toUpperCase() + nextLevel.slice(1)} level!`
      )
    } catch (err) {
      console.error('Level unlock check failed:', err)
    }

    return true
  }

  const retrySave = async () => {
    if (retryingSave) return
    setRetryingSave(true)
    await saveScore(score, questions.length)
    setRetryingSave(false)
  }

  const selectAnswer = (idx) => {
    if (revealed) return
    setChosen(idx)
    setRevealed(true)
    const q = questions[currentIdx]
    const isCorrect = idx === q.correct
    if (isCorrect) setScore(s => s + 1)
    announce(isCorrect
      ? 'Correct.'
      : `Incorrect. The correct answer was: ${q.options[q.correct]}`)
  }

  const nextQuestion = () => {
    const q = questions[currentIdx]
    const newAnswers = [...answers, {
      question:    q.question,
      chosen,
      correct:     q.correct,
      explanation: q.explanation,
      options:     q.options,
      discipline:  q.discipline,
    }]
    setAnswers(newAnswers)

    if (currentIdx + 1 >= questions.length) {
      setElapsedMs(timer.current.base + (Date.now() - timer.current.start))
      saveScore(score, questions.length)
      clearProgress(`${selectedDiscipline}-${selectedLevel}`)
      setPhase('result')
      const finalPercent = Math.round((score / questions.length) * 100)
      announce(`Quiz complete. Score: ${score} out of ${questions.length}, ${finalPercent} percent.`)
    } else {
      setCurrentIdx(i => i + 1)
      setChosen(null)
      setRevealed(false)
    }
  }

  const discInfo = (id) => {
    if (id === 'mixed') return { icon: ICONS.mixed, name: 'All Disciplines (Mixed)' }
    const d = DISCIPLINES.find(x => x.id === id)
    return d ? { icon: DISCIPLINE_ICONS[d.icon], name: d.name } : { icon: null, name: id }
  }

  const nextQuizSuggestions = useMemo(() => {
  if (phase !== 'result') return []
  const pool = userLevel === 'beginner'
    ? DISCIPLINES.filter(d => BEGINNER_DISCIPLINE_IDS.includes(d.id))
    : DISCIPLINES
  const candidates = ['mixed', ...pool.map(d => d.id)].filter(id => id !== selectedDiscipline)
  const withQuestions = candidates.filter(id => buildQuizPool(id, selectedLevel).length > 0)
  return shuffle(withQuestions).slice(0, 3)
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [phase, selectedDiscipline, selectedLevel, userLevel])

  const scorePercent = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0
  const scoreMsg = () => {
    if (scorePercent >= 90) return { msg: 'Excellent! ممتاز',               tone: 'great' }
    if (scorePercent >= 70) return { msg: 'Well done! أحسنتَ',              tone: 'good' }
    if (scorePercent >= 50) return { msg: 'Good effort! جيد',               tone: 'ok' }
    return                         { msg: 'Keep studying! استمر في الدراسة', tone: 'low' }
  }

  if (phase === 'select') {
    const selectedInfo = discInfo(selectedDiscipline)
    const visibleDisciplines = userLevel === 'beginner'
      ? DISCIPLINES.filter(d => BEGINNER_DISCIPLINE_IDS.includes(d.id))
      : DISCIPLINES
    return (
      <div className="page-content quiz-page">
        <h1 className="page-title">Quiz</h1>
        <p className="page-subtitle">اِخْتِبَار — Test your knowledge across the Islamic sciences</p>

        <div className="quiz-select-card card">
          <h2 className="quiz-select-title">Choose a discipline</h2>
          <div className="quiz-discipline-options">
            <button
              className={`quiz-disc-btn ${selectedDiscipline === 'mixed' ? 'quiz-disc-btn--active' : ''}`}
              onClick={() => setSelectedDiscipline('mixed')}
              data-a11y-label="Mixed, all disciplines"
            >
              <span className="quiz-disc-icon"><IconInline name="mixed" /></span>
              <span className="quiz-disc-name">Mixed</span>
              <span className="quiz-disc-arabic arabic">كُلّ العُلُوم</span>
            </button>
            {visibleDisciplines.map(d => (
              <button
                key={d.id}
                className={`quiz-disc-btn ${selectedDiscipline === d.id ? 'quiz-disc-btn--active' : ''}`}
                onClick={() => setSelectedDiscipline(d.id)}
                data-a11y-label={d.name}
              >
                <span className="quiz-disc-icon">{DISCIPLINE_ICONS[d.icon]}</span>
                <span className="quiz-disc-name">{d.name}</span>
                <span className="quiz-disc-arabic arabic">{d.arabicName}</span>
              </button>
            ))}
          </div>

          <div className="quiz-level-row">
            {[
              { key: 'beginner',     label: 'Beginner',     arabic: 'مُبْتَدِئ' },
              { key: 'intermediate', label: 'Intermediate', arabic: 'مُتَوَسِّط', locked: userLevel === 'beginner' },
              { key: 'advanced',     label: 'Advanced',     arabic: 'مُتَقَدِّم', locked: userLevel !== 'advanced' },
            ].map(lv => (
              <button
                key={lv.key}
                className={`quiz-level-btn quiz-level-btn--${lv.key} ${selectedLevel === lv.key ? 'quiz-level-btn--active' : ''} ${lv.locked ? 'quiz-level-btn--locked' : ''}`}
                onClick={() => !lv.locked && setSelectedLevel(lv.key)}
                title={lv.locked ? 'Complete previous level to unlock' : ''}
                data-a11y-label={`${lv.label}${lv.locked ? ', locked, complete the previous level to unlock' : ''}`}
              >
                {lv.locked ? <IconInline name="lock" /> : ''}{lv.label}
                <span className="quiz-level-arabic arabic">{lv.arabic}</span>
              </button>
            ))}
          </div>

          {savedProgress && (
            <div className="quiz-notice quiz-notice--ok">
              <span>You have an unfinished attempt at question {savedProgress.questionIndex + 1} of {savedProgress.questions.length}.</span>
              <span className="quiz-notice-actions">
                <button className="btn btn-primary" onClick={resumeQuiz}>Resume</button>
                <button className="btn btn-ghost" onClick={discardSavedProgress}>Discard</button>
              </span>
            </div>
          )}

          {noQuestionsMsg && (
            <div className="quiz-notice quiz-notice--bad">
              {noQuestionsMsg}
            </div>
          )}

          <div className="quiz-start-row">
            <p className="quiz-start-label">
  Selected: <strong className="quiz-selected-inline">
    <span className="icon-inline">{selectedInfo.icon}</span> {selectedInfo.name}
  </strong> · <strong>
                {selectedLevel.charAt(0).toUpperCase() + selectedLevel.slice(1)}
              </strong>
            </p>
            <button className="btn btn-primary" onClick={startQuiz} data-a11y-label={`Begin quiz: ${selectedInfo.name}, ${selectedLevel} level`}>Begin Quiz →</button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'active') {
    const q       = questions[currentIdx]
    const info    = discInfo(selectedDiscipline)
    const done    = currentIdx + (revealed ? 1 : 0)
    const wasRight = revealed && chosen === q.correct
    void savedTick // re-render after a save toggle
    const saved = isCardSaved(cardIdFor(q.question))
    const evidence = q.evidence || (q.reference ? { arabic: q.arabic, translation: q.translation, reference: q.reference } : null)
    const levelName = selectedLevel.charAt(0).toUpperCase() + selectedLevel.slice(1)

    return (
      <div className="page-content quiz-page qf-page">
        <div className="qf-top">
          <button type="button" className="qf-icon-btn" onClick={closeQuiz} aria-label="Close quiz and return to the picker">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <div
            className="qf-segs" role="progressbar" aria-label="Quiz progress"
            aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={done}
          >
            {questions.map((_, i) => (
              <span key={i} className={`qf-seg ${i < done ? 'qf-seg--on' : ''}`} />
            ))}
          </div>
          <button
            type="button" className={`qf-icon-btn ${saved ? 'qf-icon-btn--on' : ''}`}
            onClick={() => toggleSave(q)} aria-pressed={saved}
            aria-label={saved ? 'Remove from my cards' : 'Save to my cards'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v17l-5-4-5 4z" /></svg>
          </button>
        </div>

        <div className="qf-meta">
          <span className="qf-chip">{info.name}</span>
          <span className="qf-chip qf-chip--soft">{levelName}</span>
          <span className="qf-count">Question {currentIdx + 1} of {questions.length} · {score} correct</span>
        </div>

        <h1 className="qf-question" data-a11y-label={`Question ${currentIdx + 1} of ${questions.length}: ${q.question}`}>{q.question}</h1>

        <div className="quiz-options">
          {q.options.map((opt, idx) => {
            let cls = 'quiz-option'
            let status = ''
            if (revealed) {
              if (idx === q.correct) { cls += ' quiz-option--correct'; status = ', correct answer' }
              else if (idx === chosen && idx !== q.correct) { cls += ' quiz-option--wrong'; status = ', your answer, incorrect' }
            } else if (chosen === idx) {
              cls += ' quiz-option--selected'
            }
            return (
              <button
                key={idx}
                className={cls}
                onClick={() => selectAnswer(idx)}
                disabled={revealed}
                data-a11y-label={`Option ${String.fromCharCode(65 + idx)}: ${opt}${status}`}
              >
                <span className="quiz-option-letter">{String.fromCharCode(65 + idx)}</span>
                <span>{opt}</span>
              </button>
            )
          })}
        </div>

        {revealed && (
          <>
            <div className={`qf-answer ${wasRight ? '' : 'qf-answer--miss'}`}>
              <div className="qf-eyebrow">{wasRight ? 'CORRECT' : 'CORRECT ANSWER'}</div>
              <div className="qf-answer-text">{q.options[q.correct]}</div>
            </div>
            {evidence && (evidence.arabic || evidence.translation || evidence.reference) && (
              <div className="qf-explain">
                <div className="qf-eyebrow qf-eyebrow--ink">EVIDENCE</div>
                {evidence.arabic && <div className="qf-evidence-ar" lang="ar" dir="rtl">{evidence.arabic}</div>}
                {evidence.translation && <p>{evidence.translation}</p>}
                {evidence.reference && <span className="qf-chip qf-ref">{evidence.reference}</span>}
              </div>
            )}
            {q.explanation && (
              <div className="qf-explain" data-a11y-label={`Explanation: ${q.explanation}`}>
                <div className="qf-eyebrow qf-eyebrow--ink">EXPLANATION</div>
                <p>{q.explanation}</p>
              </div>
            )}
            <div className="qf-pair">
              {speechAvailable && (
                <button type="button" className="qf-secondary" onClick={() => toggleListen(q)} aria-pressed={speaking}>
                  {speaking ? 'Stop' : 'Listen'}
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="4" y="14" width="4" height="6" rx="1.5" /><rect x="16" y="14" width="4" height="6" rx="1.5" /></svg>
                </button>
              )}
              <button type="button" className="qf-secondary" onClick={() => toggleSave(q)} aria-pressed={saved}>
                {saved ? 'Added to cards' : 'Add to cards'}
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h6" /></svg>
              </button>
            </div>
            <button type="button" className="qf-primary" onClick={nextQuestion}>
              {currentIdx + 1 < questions.length ? 'Next question' : 'See results'}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </>
        )}
      </div>
    )
  }

  const { msg, tone } = scoreMsg()
  const headline = msg.replace(/[\u0600-\u06FF\s]+$/, '').trim()
  const arabicPart = msg.slice(headline.length).trim()
  const encouragement = {
    great: 'Outstanding. You know this material well.',
    good:  'A solid result. Keep the momentum going.',
    ok:    'A good start. A second pass will lock it in.',
    low:   'Every attempt teaches something. Review and try again.',
  }[tone]
  const mistakes = answers.filter(a => a.chosen !== a.correct)

  // Per-topic results (shown only when the quiz spanned 2+ disciplines).
  const byTopic = {}
  answers.forEach(a => {
    const id = a.discipline || selectedDiscipline
    if (!byTopic[id]) byTopic[id] = { right: 0, total: 0 }
    byTopic[id].total += 1
    if (a.chosen === a.correct) byTopic[id].right += 1
  })
  const topicRows = Object.entries(byTopic).sort((a, b) => b[1].total - a[1].total)

  // Day streak: what the app knew before this quiz, plus today if this
  // quiz just made today count.
  const todayKey = new Date().toDateString()
  const streakBefore = computeStreakFromDates(activeDateStrings)
  const streakNow = streakBefore.activeDates.has(todayKey) || saveError
    ? streakBefore.streak
    : streakBefore.streak + 1
  const RING_C = 2 * Math.PI * 77

  return (
    <div className="page-content quiz-page qf-page">
      <div className="qf-top">
        <Link to="/practice" className="qf-icon-btn" aria-label="Close results and go to Practice">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </Link>
        <div className="qf-grow" />
        <button type="button" className="qf-icon-btn" onClick={() => shareResult(discInfo(selectedDiscipline).name)} aria-label="Share your score">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 13v7h14v-7" /></svg>
        </button>
      </div>
      {shareNote && <p className="qf-toast" role="status">{shareNote}</p>}

      <div className="qf-ring-wrap" data-a11y-label={`Quiz complete. Score: ${score} out of ${questions.length}, ${scorePercent} percent. ${msg}`}>
        <div className="qf-ring">
          <svg width="168" height="168" viewBox="0 0 168 168" aria-hidden="true">
            <circle cx="84" cy="84" r="77" className="qf-ring-track" />
            <circle cx="84" cy="84" r="77" className="qf-ring-fill" strokeDasharray={`${(RING_C * scorePercent) / 100} ${RING_C}`} />
          </svg>
          <div className="qf-ring-label">
            <div className="qf-ring-score">{score}/{questions.length}</div>
            <div className="qf-ring-sub">{scorePercent}% correct</div>
          </div>
        </div>
      </div>

      <div className="qf-headline">
        <h1>{headline}</h1>
        {arabicPart && <p className="qf-arabic arabic">{arabicPart}</p>}
        <p>{encouragement}</p>
      </div>

      <div className="qf-stats">
        <div className="qf-stat"><div className="qf-stat-n">{formatTime(elapsedMs)}</div><div className="qf-stat-l">Time</div></div>
        <div className="qf-stat"><div className="qf-stat-n">{streakNow}</div><div className="qf-stat-l">Day streak</div></div>
        <div className="qf-stat"><div className="qf-stat-n">{mistakes.length}</div><div className="qf-stat-l">To review</div></div>
      </div>

      {topicRows.length >= 2 && (
        <div className="qf-explain">
          <h2 className="qf-topics-title">By topic</h2>
          <div className="qf-topics">
            {topicRows.map(([id, t]) => {
              const ratio = t.right / t.total
              return (
                <div key={id} className="qf-topic">
                  <div className="qf-topic-head">
                    <span className="qf-topic-name">{discInfo(id).name}</span>
                    <span className="qf-topic-n">{t.right} of {t.total}</span>
                  </div>
                  <div className="qf-bar" role="img" aria-label={`${t.right} of ${t.total} correct in ${discInfo(id).name}`}>
                    <div
                      className={`qf-bar-fill ${ratio === 1 ? 'qf-bar-fill--ok' : ratio < 0.5 ? 'qf-bar-fill--low' : ''}`}
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {coinsEarned > 0 && (
        <div className="quiz-unlock-banner" data-a11y-label={`You earned ${coinsEarned} coin${coinsEarned !== 1 ? 's' : ''} from this quiz.`}>
          <IconInline name="coin" /> +{coinsEarned} coin{coinsEarned !== 1 ? 's' : ''} earned
        </div>
      )}

      {saveError && (
        <div
          className="quiz-unlock-banner quiz-unlock-banner--bad"
          data-a11y-label={`This quiz was not saved. ${saveError}`}
        >
          <span><IconInline name="warning" /> This quiz wasn't saved. It won't count toward your quizzes taken or your streak. {saveError}</span>
          <button className="btn btn-ghost quiz-retry-btn" onClick={retrySave} disabled={retryingSave}>
            {retryingSave ? 'Retrying…' : 'Retry Save'}
          </button>
        </div>
      )}

      {merchCodeUnlocked && (
        <div className="quiz-unlock-banner" data-a11y-label="You have reached 5,000 coins and unlocked a merchandise redemption code.">
          <IconInline name="sparkle" /> You've reached 5,000 coins! Your redemption code is waiting in your{' '}
          <Link to="/profile" className="quiz-inline-link">Profile</Link>.
        </div>
      )}

      {unlockMsg && (
        <div className="quiz-unlock-banner">
          <IconInline name="sparkle" /> {unlockMsg}
        </div>
      )}

      {showReview && mistakes.length > 0 && (
        <div className="qf-review">
          {mistakes.map((a, i) => (
            <div
              key={i}
              className="qf-review-item"
              data-a11y-label={`Question: ${a.question}. You answered ${a.options[a.chosen]}, incorrect. Correct answer: ${a.options[a.correct]}. ${a.explanation}`}
            >
              <p className="qf-review-q">{a.question}</p>
              <p className="qf-review-line">You chose <em className="wrong-text">{a.options[a.chosen]}</em></p>
              <p className="qf-review-line">Correct: <em className="correct-text">{a.options[a.correct]}</em></p>
              {a.explanation && <p className="qf-review-exp">{a.explanation}</p>}
            </div>
          ))}
        </div>
      )}

      <div className="qf-actions">
        {mistakes.length > 0 ? (
          <>
            <button type="button" className="qf-primary" onClick={() => setShowReview(v => !v)} aria-expanded={showReview}>
              {showReview ? 'Hide mistakes' : `Review ${mistakes.length} ${mistakes.length === 1 ? 'mistake' : 'mistakes'}`}
            </button>
            <button type="button" className="qf-secondary" onClick={startQuiz}>Try again</button>
          </>
        ) : (
          <button type="button" className="qf-primary" onClick={startQuiz}>Try again</button>
        )}
        <Link to="/practice" className="qf-secondary">Back to Practice</Link>
        <button type="button" className="qf-text-btn" onClick={() => setPhase('select')}>Change discipline</button>
      </div>

      {nextQuizSuggestions.length > 0 && (
        <div className="qf-next">
          <h2 className="qf-next-title">Next quiz</h2>
          <div className="quiz-discipline-options">
            {nextQuizSuggestions.map(id => {
              const info = discInfo(id)
              return (
                <button
                  key={id}
                  className="quiz-disc-btn"
                  onClick={() => beginQuizWith(id, selectedLevel)}
                  data-a11y-label={`Start a ${info.name} quiz, ${selectedLevel} level`}
                >
                  <span className="quiz-disc-icon"><span className="icon-inline">{info.icon}</span></span>
                  <span className="quiz-disc-name">{info.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
