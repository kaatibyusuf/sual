import React, { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import './LevelSelect.css'

const ICONS = {
  beginner: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21V10" />
      <path d="M12 14c0-4-3-6-7-6 0 4 3 6 7 6z" />
      <path d="M12 10c0-4 3-6 7-6 0 4-3 6-7 6z" />
    </svg>
  ),
  intermediate: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <line x1="9" y1="7" x2="15" y2="7" />
      <line x1="9" y1="11" x2="15" y2="11" />
    </svg>
  ),
  advanced: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9l10-5 10 5-10 5-10-5z" />
      <path d="M6 11.5v4c0 1.5 2.7 3 6 3s6-1.5 6-3v-4" />
      <path d="M22 9v6" />
    </svg>
  ),
}

// Beginner is displayed in English throughout, as before. Intermediate
// and Advanced are displayed fully in Arabic (description, curriculum,
// requirement, CTA) — only the top-level `label` (used elsewhere in the
// app, e.g. Home's level badge) and the stored `key` stay in English,
// since those aren't user-facing translation targets and other parts
// of the app key off `key`/`label` directly.
const LEVELS = [
  {
    key: 'beginner',
    label: 'Beginner',
    arabic: 'مُبْتَدِئ',
    icon: 'beginner',
    tone: 'mint',
    rtl: false,
    description: 'New to the Islamic sciences? Start here with the essentials of Fiqh, Seerah, and Arabic.',
    includesTitle: 'What you will study:',
    includes: [
      'Core Fiqh — Taharah, Salah, Zakah, Sawm, Hajj',
      'Foundational Seerah — Birth to Hijrah',
      'Basic Arabic — Root system, verb forms',
    ],
    requirementLabel: 'Requirement:',
    requirement: 'No prior requirement — start immediately',
    cta: 'Begin as Beginner →',
  },
  {
    key: 'intermediate',
    label: 'Intermediate',
    arabic: 'مُتَوَسِّط',
    icon: 'intermediate',
    tone: 'amber',
    rtl: true,
    description: 'لمن أتمّ الأساسيات ويريد التعمّق في أقوال العلماء والنصوص الكلاسيكية.',
    includesTitle: 'ما ستدرسه:',
    includes: [
      'الفقه المتقدم — الخلاف، المقاصد، المعاملات',
      'السيرة التفصيلية — العهد المدني، الغزوات، الصحابة',
      'أصول الفقه — مبادئ الاجتهاد والاستنباط',
    ],
    requirementLabel: 'الشرط:',
    requirement: 'إتمام جميع محتوى المستوى المبتدئ بمعدل ٧٠٪ في الاختبارات',
    cta: '← ابدأ كمتوسط',
  },
  {
    key: 'advanced',
    label: 'Advanced',
    arabic: 'مُتَقَدِّم',
    icon: 'advanced',
    tone: 'lilac',
    rtl: true,
    description: 'أنت طالب علم جاد تتعامل مع النصوص الكلاسيكية، ومناهج العلماء، والتحليل العميق للعلوم الإسلامية.',
    includesTitle: 'ما ستدرسه:',
    includes: [
      'فقه النوازل — الأحكام المعاصرة',
      'التفسير — المنهج الكلاسيكي والتحليلي',
      'علوم الحديث — المصطلح، الرجال، التخريج',
    ],
    requirementLabel: 'الشرط:',
    requirement: 'إتمام جميع محتوى المستوى المتوسط بمعدل ٧٥٪ في الاختبارات',
    cta: '← ابدأ كمتقدم',
  },
]

// Turns the RPC's { failing: [{ discipline, attempts, average }] }
// array into a readable sentence fragment for the error banner, e.g.
// "nahw (0 attempts, 0% avg), sarf (3 attempts, 61.5% avg)" — so a
// rejected level-up tells the user exactly which discipline(s) still
// need work, rather than a bare "requirement not met."
function describeFailingDisciplines(failing) {
  if (!Array.isArray(failing) || failing.length === 0) return null
  return failing
    .map(f => `${f.discipline} (${f.attempts} attempt${f.attempts === 1 ? '' : 's'}, ${f.average}% avg)`)
    .join(', ')
}

// FIX: a raw network failure (no connectivity, request never reached
// the server at all) surfaces from the browser as a bare
// `TypeError: Failed to fetch` — a message written for a developer's
// console, not a person tapping a level card on patchy mobile data.
// This distinguishes "the request never reached the server" from
// "the server responded and said no" (handled separately via
// data.reason above) and shows a plain-language, actionable message
// only for the former. Genuine validation messages from
// request_level_up are left exactly as the server sent them, since
// those are already specific and useful (e.g. which discipline still
// needs work).
function describeNetworkFailure(err) {
  const isNetworkFailure =
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed/i.test(err?.message || '')
  if (!isNetworkFailure) return null
  return 'Could not reach the server. Please check your connection and try again.'
}

const GOALS = [
  { min: 5, name: 'Light', sub: 'A few minutes, every day' },
  { min: 10, name: 'Steady', sub: 'Enough to build a real habit' },
  { min: 20, name: 'Serious', sub: 'Lessons plus daily review' },
  { min: 30, name: 'Intensive', sub: 'For dedicated students' },
]
const GOAL_KEY = 'sual-daily-goal'

function readGoal() {
  try {
    const v = Number(localStorage.getItem(GOAL_KEY))
    return GOALS.some(g => g.min === v) ? v : 10
  } catch { return 10 }
}

export default function LevelSelect({ user, onLevelSelected }) {
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState(null)
  // Step 1 asks for a daily time goal (kept on this device), step 2 is the
  // level choice, which is the step that actually completes onboarding.
  const [step, setStep] = useState('goal')
  const [goal, setGoal] = useState(readGoal)

  const confirmGoal = () => {
    try { localStorage.setItem(GOAL_KEY, String(goal)) } catch { /* private mode: goal just isn't remembered */ }
    setStep('level')
  }

  // FIX: this used to upsert user_levels directly from the client
  // with whatever level was clicked — no server-side check of the
  // stated 70%/75% quiz-average requirement existed anywhere, so any
  // signed-in user could set current_level to 'advanced' immediately.
  // Now routed through request_level_up(), a SECURITY DEFINER
  // Postgres function that independently checks quiz_history before
  // writing anything — the client can no longer just assert a level.
  const choose = async (levelKey) => {
    if (saving) return
    setSaving(levelKey)
    setError(null)
    try {
      const { data, error } = await supabase.rpc('request_level_up', { target_level: levelKey })
      if (error) throw error

      if (!data.ok) {
        const detail = describeFailingDisciplines(data.failing)
        setError(detail ? `${data.reason}: ${detail}` : (data.reason || 'That level is not available yet.'))
        setSaving(null)
        return
      }

      onLevelSelected(data.level)
    } catch (err) {
      console.error('request_level_up failed:', err)
      setError(describeNetworkFailure(err) || err.message || 'Something went wrong. Please try again.')
      setSaving(null)
    }
  }

  if (step === 'goal') {
    return (
      <div className="level-select-page">
        <div className="level-select-inner level-select-inner--narrow">
          <div className="ls-topbar">
            <div className="ls-steps" aria-hidden="true">
              <span className="ls-step ls-step--on" /><span className="ls-step" />
            </div>
            <span className="ls-count">1 of 2</span>
          </div>
          <h1 className="level-select-title">How much time can you give each day?</h1>
          <p className="level-select-subtitle">Small and steady beats big and rare. You can change this any time.</p>
          <div className="ls-goals" role="radiogroup" aria-label="Daily time goal">
            {GOALS.map(g => {
              const on = goal === g.min
              return (
                <button
                  key={g.min}
                  role="radio"
                  aria-checked={on}
                  className={`ls-goal${on ? ' ls-goal--on' : ''}`}
                  onClick={() => setGoal(g.min)}
                  data-a11y-label={`${g.name}, ${g.min} minutes a day. ${g.sub}.${on ? ' Selected.' : ''}`}
                >
                  <span className="ls-goal-num"><b>{g.min}</b><i>min</i></span>
                  <span className="ls-goal-text"><span className="ls-goal-name">{g.name}</span><span className="ls-goal-sub">{g.sub}</span></span>
                  <span className="ls-goal-radio">{on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l4 4 10-10" /></svg>}</span>
                </button>
              )
            })}
          </div>
          <button className="ls-continue" onClick={confirmGoal}>Continue</button>
        </div>
      </div>
    )
  }

  return (
    <div className="level-select-page">
      <div className="level-select-inner">
        <div className="ls-topbar">
          <button className="ls-back" onClick={() => setStep('goal')} aria-label="Back" disabled={!!saving}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div className="ls-steps" aria-hidden="true">
            <span className="ls-step ls-step--on" /><span className="ls-step ls-step--on" />
          </div>
          <span className="ls-count">2 of 2</span>
        </div>
        <div className="level-select-header">
          <h1 className="level-select-title">Choose your level</h1>
          <p className="level-select-subtitle">
            اِخْتَرْ مُسْتَوَاكَ — Select the level that best describes where you are in your journey of Islamic knowledge.
            You can advance to higher levels as you progress. Tapping a level saves it immediately.
          </p>
        </div>

        {error && (
          <div className="level-select-error" role="alert">{error}</div>
        )}

        <div className="level-select-cards">
          {LEVELS.map(level => {
            const isSaving = saving === level.key
            const spokenName = level.rtl ? level.arabic : level.label
            return (
              <button
                key={level.key}
                className={`level-card level-card--${level.tone} ${isSaving ? 'level-card--selected' : ''} ${level.rtl ? 'level-card--rtl' : ''}`}
                onClick={() => choose(level.key)}
                disabled={!!saving}
                dir={level.rtl ? 'rtl' : 'ltr'}
                data-a11y-label={`${spokenName}. ${level.description} ${level.requirementLabel} ${level.requirement}`}
                style={{ opacity: saving && !isSaving ? 0.5 : 1 }}
              >
                <div className="level-card-top">
                  <span className="level-card-icon">{ICONS[level.icon]}</span>
                  <div className="level-card-titles">
                    <h2 className={`level-card-label ${level.rtl ? 'arabic' : ''}`}>
                      {level.rtl ? level.arabic : level.label}
                    </h2>
                    {!level.rtl && <p className="level-card-arabic arabic">{level.arabic}</p>}
                  </div>
                  <div className={`level-card-check ${isSaving ? 'level-card-check--active' : ''}`}>
                    {isSaving ? '…' : ''}
                  </div>
                </div>

                <p className={`level-card-desc ${level.rtl ? 'arabic' : ''}`}>{level.description}</p>

                <div className="level-card-includes">
                  <p className={`level-card-includes-title ${level.rtl ? 'arabic' : ''}`}>{level.includesTitle}</p>
                  {level.includes.map((item, i) => (
                    <div key={i} className="level-card-include-item">
                      <span className="level-card-include-dot" />
                      <span className={level.rtl ? 'arabic' : ''}>{item}</span>
                    </div>
                  ))}
                </div>

                <div className="level-card-req">
                  <span className={`level-card-req-label ${level.rtl ? 'arabic' : ''}`}>{level.requirementLabel}</span>
                  <span className={`level-card-req-text ${level.rtl ? 'arabic' : ''}`}>{level.requirement}</span>
                </div>

                <div className={`level-card-cta ${level.rtl ? 'arabic' : ''}`}>
                  {isSaving ? (level.rtl ? '...جارٍ الحفظ' : 'Saving...') : level.cta}
                </div>
              </button>
            )
          })}
        </div>

        <p className="level-select-note">
          The Prophet ﷺ said: "Whoever Allah wants good for, He gives him understanding of the religion."
          <br /><span>Sahih Bukhari 71</span>
        </p>
      </div>
    </div>
  )
}
