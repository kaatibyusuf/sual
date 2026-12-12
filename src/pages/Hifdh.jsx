import React, { useState, useEffect, useMemo, useRef } from 'react'
import { COLLECTIONS } from '../data/collections.js'
import {
  isDue,
  advanceBox,
  strengthOf,
  shuffle,
} from '../lib/spacedRepetition.js'
import { getHifdhProgress, saveHifdhProgress } from '../lib/hifdhProgress.js'
import { getScopeSet, setScopeSet, clearScopeSet } from '../lib/hifdhScope.js'
import { surahToJuz, ayahToJuz } from '../lib/quranJuz.js'
import { supabase } from '../lib/supabase.js'
import './Hifdh.css'

const SESSION_SIZE = 10
const QUESTIONS_PER_ITEM = 3
const MCQ_OPTION_COUNT = 5

// How much gets shown before the blank, and how much has to be
// typed from memory, is capped rather than left as a straight 55/45
// split of the whole passage. For a short hadith or short ayah that
// changes nothing. For a long one (a full Umdatul-Ahkam entry can run
// well past 50 words), an uncapped split means a long wall of Arabic
// to read through before reaching the input, and then a long
// remainder to type — both of which get worse the longer the source
// passage is, which is backwards: the point is testing whether the
// next few words come to mind, not reproducing an entire hadith.
const MAX_RECALL_LEAD_WORDS = 18
const MAX_RECALL_TAIL_WORDS = 14

// Cap on how far makeBackwardRecall will extend an anchor snippet
// while searching for one that uniquely identifies a single spot in
// the passage. Kept modest so the "anchor" stays a small pointer
// into the text, not a growing chunk of free recall shown for free.
const MAX_ANCHOR_WORDS = 6

function words(text) {
  return (text || '').split(/\s+/).filter(Boolean)
}

// FIX: the alef-folding class was missing ٱ (U+0671, ARABIC LETTER
// ALEF WASLA) — the character Tanzil's Uthmani Qur'an text uses for
// the definite article and hamzat-wasl forms (ٱللَّه, ٱلصِّرَٰطَ,
// ٱلَّذِينَ, etc). A spoken recitation transcribed by gpt-4o-mini-transcribe
// comes back in ordinary orthography (ا), so any passage using ٱ —
// which is most of them, since it covers the definite article —
// normalized to two DIFFERENT strings on the expected side vs the
// transcript side, failing an otherwise word-perfect answer. See
// hifdh-voice-check/index.ts, which mirrors this function and had
// the exact same gap; both were fixed together.
function normalizeArabic(str) {
  return (str || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[إأآاٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
}

// Word-level diff between what was typed/heard and the correct
// answer, via a standard LCS alignment on the normalized word
// sequences. Returns the CORRECT answer's words each tagged with
// whether the person actually produced that word (in order), plus a
// count of extra words they typed/said that don't belong anywhere in
// the correct sequence — used to highlight specifically which words
// were missed rather than just re-showing the whole correct answer
// as an undifferentiated block after a wrong attempt.
function diffWords(attemptText, correctText) {
  const attemptWords = words(attemptText)
  const correctWordsArr = words(correctText)
  const a = attemptWords.map(normalizeArabic)
  const b = correctWordsArr.map(normalizeArabic)
  const m = a.length
  const n = b.length

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }

  const matchedCorrect = new Array(n).fill(false)
  let i = m
  let j = n
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      matchedCorrect[j - 1] = true
      i--
      j--
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--
    } else {
      j--
    }
  }

  return {
    correctDiff: correctWordsArr.map((word, idx) => ({ word, matched: matchedCorrect[idx] })),
    extraCount: attemptWords.length - dp[m][n],
  }
}

// Turns a chapter slug like "purification" or "hunting_and_slaughter"
// into a readable heading when grouping the non-Qur'an scope chips
// below by chapter — a plain fallback rather than assuming a display
// label lookup exists for every collection's chapters.
function prettifyChapterSlug(slug) {
  return String(slug).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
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

function assembleOptions(correct, distractors, position) {
  const shuffledDistractors = shuffle(distractors)
  const options = new Array(distractors.length + 1)
  options[position] = { ...correct, correct: true }
  let d = 0
  for (let i = 0; i < options.length; i++) {
    if (i === position) continue
    options[i] = { ...shuffledDistractors[d], correct: false }
    d++
  }
  return options
}

function makeFillBlank(item, pool) {
  const w = words(item.arabic)
  const candidates = w
    .map((word, i) => ({ word, i }))
    .filter(({ word, i }) => i > 0 && word.length >= 4)
  if (candidates.length === 0) return null
  const target = candidates[Math.floor(Math.random() * candidates.length)]

  const blanked = w.map((word, i) => (i === target.i ? '______' : word)).join(' ')

  const otherWords = pool
    .filter(it => it.key !== item.key)
    .flatMap(it => words(it.arabic))
    .filter(word => word !== target.word)

  const closeLength = shuffle(
    otherWords.filter(word => Math.abs(word.length - target.word.length) <= 1)
  )
  const fallback = shuffle(otherWords.filter(word => word.length >= 4))
  const distractorWords = [...new Set([...closeLength, ...fallback])].slice(0, 4)

  if (distractorWords.length < 4) return null

  return {
    type: 'blank',
    itemKey: item.key,
    prompt: 'Which word completes this passage?',
    arabicPrompt: blanked,
    correct: { text: target.word },
    distractors: distractorWords.map(word => ({ text: word })),
  }
}

// Drill 2 of 9: triple word gap — the same idea as makeFillBlank but
// three consecutive words are blanked as one span, tested as a
// single phrase rather than a single word. Distractor phrases are
// pulled the same way (a same-length span from elsewhere in the
// pool), not just three random unrelated words, so a wrong option
// still reads as a plausible phrase rather than an obvious non-answer.
function makeTripleBlank(item, pool) {
  const w = words(item.arabic)
  if (w.length < 7) return null
  const maxStart = w.length - 3
  if (maxStart < 1) return null
  const startIdx = 1 + Math.floor(Math.random() * maxStart)
  if (startIdx + 3 > w.length) return null

  const targetPhrase = w.slice(startIdx, startIdx + 3).join(' ')
  const blanked = [...w.slice(0, startIdx), '______', ...w.slice(startIdx + 3)].join(' ')

  const distractorPhrases = []
  for (const it of shuffle(pool.filter(other => other.key !== item.key))) {
    const iw = words(it.arabic)
    if (iw.length < 3) continue
    const s = Math.floor(Math.random() * (iw.length - 2))
    const phrase = iw.slice(s, s + 3).join(' ')
    if (phrase !== targetPhrase && !distractorPhrases.includes(phrase)) distractorPhrases.push(phrase)
    if (distractorPhrases.length >= 4) break
  }
  if (distractorPhrases.length < 4) return null

  return {
    type: 'blank3',
    itemKey: item.key,
    prompt: 'Which three words complete this passage?',
    arabicPrompt: blanked,
    correct: { text: targetPhrase },
    distractors: distractorPhrases.map(text => ({ text })),
  }
}

function makeContinuation(item, pool) {
  const w = words(item.arabic)
  if (w.length < 12) return null
  const split = Math.max(4, Math.floor(w.length / 3))
  const shown = w.slice(0, split).join(' ')
  const continuation = w.slice(split, split + 6).join(' ') + '...'

  const nearby = pool.filter(
    it => it.key !== item.key && Math.abs(it.num - item.num) <= 4 && words(it.arabic).length >= 12
  )
  const far = pool.filter(
    it => it.key !== item.key && Math.abs(it.num - item.num) > 4 && words(it.arabic).length >= 12
  )
  const sourcePool = [...shuffle(nearby), ...shuffle(far)]

  const distractors = sourcePool.slice(0, 4).map(it => {
    const iw = words(it.arabic)
    const s = Math.max(2, Math.floor(iw.length / 3))
    return { text: iw.slice(s, s + 6).join(' ') + '...' }
  })

  if (distractors.length < 4) return null

  return {
    type: 'continue',
    itemKey: item.key,
    prompt: 'How does this passage continue?',
    arabicPrompt: shown + ' ...',
    correct: { text: continuation },
    distractors,
  }
}

// Drill 4 of 9: endings — the mirror of continuation. Shown the tail
// of a passage, guess how it begins, rather than shown the start and
// asked how it continues. This catches memorization that only flows
// forward: someone who can always complete a passage once they're
// given the opening words, but couldn't place it if they came across
// the ending first, hasn't fully secured it either way round.
function makeEnding(item, pool) {
  const w = words(item.arabic)
  if (w.length < 12) return null
  const split = Math.max(4, Math.floor(w.length / 3))
  const shownTail = w.slice(w.length - split).join(' ')
  const leadCount = Math.min(6, w.length - split)
  const beginning = w.slice(0, leadCount).join(' ')
  if (words(beginning).length < 2) return null

  const nearby = pool.filter(
    it => it.key !== item.key && Math.abs(it.num - item.num) <= 4 && words(it.arabic).length >= 12
  )
  const far = pool.filter(
    it => it.key !== item.key && Math.abs(it.num - item.num) > 4 && words(it.arabic).length >= 12
  )
  const sourcePool = [...shuffle(nearby), ...shuffle(far)]

  const distractors = sourcePool.slice(0, 4).map(it => {
    const iw = words(it.arabic)
    return { text: iw.slice(0, Math.min(6, iw.length)).join(' ') }
  })

  if (distractors.length < 4) return null

  return {
    type: 'ending',
    itemKey: item.key,
    prompt: 'This passage ends as shown below — how does it begin?',
    arabicPrompt: '... ' + shownTail,
    correct: { text: beginning },
    distractors,
  }
}

function makeWhichItem(item, pool, collection) {
  const wrongLabels = shuffle(
    pool.filter(it => it.key !== item.key && it.label !== item.label)
  ).slice(0, 4)

  if (wrongLabels.length < 4) return null

  return {
    type: 'number',
    itemKey: item.key,
    prompt: `Which ${collection.itemNoun} of ${collection.collectionName} is this?`,
    arabicPrompt: item.arabic,
    correct: { text: item.label },
    distractors: wrongLabels.map(it => ({ text: it.label })),
  }
}

function makeMeta(item, pool, collection) {
  const otherMeta = shuffle(
    [...new Set(pool.filter(it => it.key !== item.key).map(it => it.meta))]
      .filter(m => m && m !== item.meta)
  ).slice(0, 4)

  if (!item.meta || otherMeta.length < 4) return null

  return {
    type: 'meta',
    itemKey: item.key,
    prompt: `What is associated with this ${collection.itemNoun}?`,
    arabicPrompt: item.arabic,
    correct: { text: item.meta },
    distractors: otherMeta.map(m => ({ text: m })),
  }
}

// Type 5 (typed, no multiple choice): the real hifdh test. Shows a
// lead-in and requires typing the rest of the passage from memory.
function makeCompleteRecall(item) {
  const w = words(item.arabic)
  if (w.length < 8) return null
  const idealCut = Math.max(4, Math.floor(w.length * 0.55))
  const cut = Math.min(idealCut, MAX_RECALL_LEAD_WORDS)
  const lead = w.slice(0, cut).join(' ')
  const tail = w.slice(cut, cut + MAX_RECALL_TAIL_WORDS).join(' ')
  if (words(tail).length < 2) return null

  return {
    type: 'complete',
    itemKey: item.key,
    prompt: 'Type the rest of this passage from memory (no diacritics needed).',
    arabicPrompt: lead + ' ...',
    answer: tail,
  }
}

// Returns the length (1..maxLen) of the shortest word-sequence
// starting at index `start` that occurs ONLY at `start` within `w`
// — i.e. a snippet a person could look at and know unambiguously
// which single spot in the passage it marks. Returns null if no
// such unique window exists within maxLen: this position genuinely
// can't be pinned down as a single spot in this passage (typically
// because the passage rhymes or repeats a short phrase — very
// common in poetry — and this position's few surrounding words
// happen to recur elsewhere too).
function findUniqueAnchorLength(w, start, maxLen) {
  const cap = Math.min(maxLen, w.length - start)
  for (let len = 1; len <= cap; len++) {
    const candidate = w.slice(start, start + len).join(' ')
    let occurrences = 0
    for (let i = 0; i <= w.length - len; i++) {
      if (w.slice(i, i + len).join(' ') === candidate) occurrences++
      if (occurrences > 1) break
    }
    if (occurrences === 1) return len
  }
  return null
}

// Drill 5 of 9: backward recall. Shown an anchor point partway
// through a passage, the answer required is the words that come
// BEFORE it, typed starting with the word immediately preceding the
// anchor and working backward from there — not just "what came
// before" in forward reading order. This is graded with the same
// exact-string comparison submitTyped already uses for `complete`
// (currentQ.answer stores the words pre-reversed into the required
// order), which is why it's deliberately typed-only — see the note
// on the mic UI further down for why voice isn't offered for this
// drill specifically.
//
// FIX: the anchor snippet shown to mark "starting from this point"
// used to be a fixed w.slice(cut, cut+4) with no check that those
// words were unique within the passage. In rhyming or repetitive
// text (e.g. a matn/poem like Tuhfatul Atfal, where short rhyme
// words recur by design, sometimes with only 1 word left to show
// once `cut` lands near the end of a short passage), the exact same
// anchor snippet can legitimately mark TWO different spots in the
// text — but only one specific `preceding` sequence was ever stored
// as "the" answer. Reciting correctly from the OTHER, identical-
// looking occurrence then got marked wrong, for a genuinely correct
// answer. Now every candidate cut point is checked via
// findUniqueAnchorLength, and only ones with a provably unique
// anchor are used; ambiguous cut points are skipped entirely rather
// than ever being asked.
function makeBackwardRecall(item) {
  const w = words(item.arabic)
  if (w.length < 8) return null

  const minCut = 3
  const maxCut = Math.min(w.length - 1, minCut + MAX_RECALL_LEAD_WORDS + 6)
  if (maxCut <= minCut) return null

  // Try every possible cut point, in random order, and use the first
  // one whose anchor snippet is genuinely unique in this passage.
  const candidates = shuffle(
    Array.from({ length: maxCut - minCut + 1 }, (_, i) => minCut + i)
  )

  for (const cut of candidates) {
    const precedingCount = Math.min(cut, MAX_RECALL_TAIL_WORDS)
    const preceding = w.slice(cut - precedingCount, cut)
    if (preceding.length < 2) continue

    const anchorLen = findUniqueAnchorLength(w, cut, MAX_ANCHOR_WORDS)
    if (anchorLen === null) continue // ambiguous at this spot — try another cut

    const anchorContext = w.slice(cut, cut + anchorLen).join(' ')

    return {
      type: 'backward',
      itemKey: item.key,
      prompt: 'Starting from this point, recite backward — type the word immediately before it, then the one before that, and so on.',
      arabicPrompt: anchorContext + ' ...',
      answer: [...preceding].reverse().join(' '),
    }
  }

  return null // no unambiguous anchor point exists anywhere in this passage
}

// Drill 8 & 9 of 9: collection sequence (forward and reverse) and
// segment reconstruction share one underlying question shape — a set
// of shuffled Arabic pieces that have to be tapped back into their
// correct order — so they share one render branch (`type: 'order'`)
// and one pair of maker functions below, rather than being two
// separate UIs for what's mechanically the same task at two
// different scales (across items vs. within one passage).
//
// Deliberately NOT shown: the item's label or number on the piece
// buttons. Showing "Ayah 4" / "Hadith 7" would turn this into
// sorting visible numbers, not a memorization test — the piece text
// is always a short snippet of the actual Arabic, so ordering it
// correctly requires actually knowing the sequence.
function makeCollectionSequence(dueItems, pool, collection, reverse) {
  const eligible = dueItems.filter(it => typeof it.num === 'number')
  if (eligible.length < 3) return null
  const count = Math.min(4, eligible.length)
  const chosenInOrder = shuffle(eligible).slice(0, count).sort((a, b) => a.num - b.num)
  const correctSequence = reverse ? [...chosenInOrder].reverse() : chosenInOrder

  const pieces = shuffle(chosenInOrder.map(it => {
    const w = words(it.arabic)
    const snippet = w.slice(0, 6).join(' ') + (w.length > 6 ? '…' : '')
    return { id: it.key, text: snippet }
  }))

  return {
    type: 'order',
    itemKeys: chosenInOrder.map(it => it.key),
    prompt: reverse
      ? `Tap these ${collection.itemNounPlural} into order, latest to earliest.`
      : `Tap these ${collection.itemNounPlural} into order, earliest to latest.`,
    pieces,
    correctOrder: correctSequence.map(it => it.key),
  }
}

function makeSegmentReconstruction(item, collection) {
  const w = words(item.arabic)
  if (w.length < 16) return null
  const chunkCount = w.length >= 24 ? 4 : 3
  const chunkSize = Math.ceil(w.length / chunkCount)

  const chunks = []
  for (let i = 0; i < chunkCount; i++) {
    const slice = w.slice(i * chunkSize, i * chunkSize + chunkSize)
    if (slice.length === 0) break
    chunks.push(slice.join(' '))
  }
  if (chunks.length < 3) return null

  const pieces = shuffle(chunks.map((text, i) => ({ id: `${item.key}__seg${i}`, text })))
  const correctOrder = chunks.map((_, i) => `${item.key}__seg${i}`)

  return {
    type: 'order',
    itemKeys: [item.key],
    prompt: `Reassemble this ${collection.itemNoun} in its correct order.`,
    pieces,
    correctOrder,
  }
}

// Focused review modes — each restricts which question generators
// buildSession draws from, instead of always mixing all types. This
// is the direct answer to "quizzes about guessing the surah" and
// "complete this ayah without knowing the surah first": the
// underlying question types (makeWhichItem, makeContinuation,
// makeCompleteRecall) already existed and already never reveal which
// surah/hadith you're on during an active question — what was
// actually missing was a way to CHOOSE to drill one of them
// specifically, instead of it being one of several types that might
// or might not come up for a given item.
const SESSION_MODES = {
  mixed:    { label: 'Mixed Review',   desc: () => 'A blend of every question type — the default.' },
  identify: { label: 'Identify',       desc: (c) => `Guess which ${c.itemNoun} a passage is from — no context given.` },
  complete: { label: 'Blind Complete', desc: () => 'Continue the passage from memory, without being told which one it is.' },
}

function makersForMode(mode, item, pool, collection) {
  if (mode === 'identify') {
    return [() => makeWhichItem(item, pool, collection)]
  }
  if (mode === 'complete') {
    return shuffle([
      () => makeCompleteRecall(item),
      () => makeContinuation(item, pool),
    ])
  }
  return shuffle([
    () => makeFillBlank(item, pool),
    () => makeTripleBlank(item, pool),
    () => makeContinuation(item, pool),
    () => makeEnding(item, pool),
    () => makeWhichItem(item, pool, collection),
    () => makeMeta(item, pool, collection),
    () => makeCompleteRecall(item),
    () => makeBackwardRecall(item),
  ])
}

function buildSession(dueItems, pool, collection, mode = 'mixed') {
  const raw = []
  dueItems.forEach(item => {
    const makers = makersForMode(mode, item, pool, collection)
    // Focused modes only offer 1-2 generators per item, so cap at
    // however many actually exist rather than forcing QUESTIONS_PER_ITEM
    // attempts that would just fail past what's available.
    const perItemCap = mode === 'mixed' ? QUESTIONS_PER_ITEM : makers.length
    let added = 0
    for (const make of makers) {
      if (added >= perItemCap) break
      const q = make()
      if (q) { raw.push(q); added++ }
    }
  })

  // Segment reconstruction and collection sequence span multiple
  // words/items rather than being generated per due item, so they're
  // appended once per session (mixed mode only) instead of through
  // the per-item loop above. Capped at one of each so the hardest
  // drill in the set doesn't dominate a session — it's meant to show
  // up occasionally once the basics are solid, not every review.
  if (mode === 'mixed') {
    for (const item of shuffle(dueItems)) {
      const q = makeSegmentReconstruction(item, collection)
      if (q) { raw.push(q); break }
    }

    if (dueItems.length >= 3) {
      const reverse = Math.random() < 0.5
      const q = makeCollectionSequence(dueItems, pool, collection, reverse)
      if (q) raw.push(q)
    }
  }

  const ordered = shuffle(raw)
  const cyclePosition = createPositionCycler(MCQ_OPTION_COUNT)
  return ordered.map(q => {
    if (q.type === 'complete' || q.type === 'backward' || q.type === 'order') return q
    const position = cyclePosition()
    return {
      ...q,
      options: assembleOptions(q.correct, q.distractors, position),
    }
  })
}

const HIFDH_TONES = ['sky', 'mint', 'amber', 'lilac', 'rose', 'teal']

export default function Hifdh({ user = null }) {
  const [collectionId, setCollectionId] = useState(null)
  const collection = useMemo(
    () => COLLECTIONS.find(c => c.id === collectionId) || null,
    [collectionId]
  )
  const [sessionMode, setSessionMode] = useState('mixed')

  const [progress, setProgress] = useState({})
  const [progressLoading, setProgressLoading] = useState(false)
  const [allProgress, setAllProgress] = useState({})

  const [scopeSet, setScopeSetState] = useState(null)
  const [scopeLoading, setScopeLoading] = useState(false)

  const [session, setSession] = useState(null)
  const [qIndex, setQIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [typedAnswer, setTypedAnswer] = useState('')
  const [typedSubmitted, setTypedSubmitted] = useState(false)
  const [typedCorrect, setTypedCorrect] = useState(false)
  const [results, setResults] = useState({})
  const [finished, setFinished] = useState(false)

  // State for the 'order' question type (collection sequence,
  // segment reconstruction) — tracks which pieces have been tapped
  // and in what order, separately from the MCQ `selected` and typed
  // `typedAnswer`/`typedSubmitted` state above, since it's neither.
  const [orderPicked, setOrderPicked] = useState([])
  const [orderSubmitted, setOrderSubmitted] = useState(false)
  const [orderCorrect, setOrderCorrect] = useState(false)

  // A mistakes-review round (started from the "Review N missed"
  // button on the finished screen) reuses the exact same session
  // machinery as a normal review, but is a low-stakes redo: it does
  // NOT touch the Leitner box or write to hifdh_progress, since
  // scoring it the same way a real due-review is scored would let a
  // single missed item silently get re-scheduled twice for one
  // actual lapse. It exists purely for immediate reinforcement.
  const [isPracticeSession, setIsPracticeSession] = useState(false)

  const [voiceSupported] = useState(() => typeof window !== 'undefined' && !!(navigator.mediaDevices && window.MediaRecorder))
  // Live word-by-word preview, using the browser's native speech
  // recognition where available — Chrome/Edge only in practice, no
  // Firefox support, spotty Safari. This is display-only: the actual
  // correct/incorrect scoring still comes from hifdh-voice-check
  // (gpt-4o-mini-transcribe) on submit, since the browser API's
  // Arabic accuracy isn't reliable enough to trust for grading, only
  // for "yes, words are appearing as I speak."
  const [liveSupported] = useState(() => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition))
  const [liveTranscript, setLiveTranscript] = useState('')
  const recognitionRef = useRef(null)
  const [isRecording, setIsRecording] = useState(false)
  const [hasRecording, setHasRecording] = useState(false) // stopped, not yet submitted — lets the take be discarded and redone
  const [voiceChecking, setVoiceChecking] = useState(false)
  const [voiceResult, setVoiceResult] = useState(null)
  const [voiceError, setVoiceError] = useState(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])

  // Safety net: if the person navigates away mid-recording (tab
  // switch, back button, etc.), stop the mic and recognizer instead
  // of leaving them running in the background.
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null
        recognitionRef.current.stop()
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop()
      }
    }
  }, [])
  const recordedBlobRef = useRef(null)

  useEffect(() => {
    if (!collectionId) return
    let cancelled = false
    setProgressLoading(true)
    getHifdhProgress(user, collectionId).then(p => {
      if (!cancelled) {
        setProgress(p)
        setProgressLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [collectionId, user])

  useEffect(() => {
    if (!collectionId) return
    let cancelled = false
    setScopeLoading(true)
    getScopeSet(user, collectionId).then(s => {
      if (!cancelled) {
        setScopeSetState(s)
        setScopeLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [collectionId, user])

  useEffect(() => {
    let cancelled = false
    Promise.all(COLLECTIONS.map(c => getHifdhProgress(user, c.id).then(p => [c.id, p])))
      .then(entries => {
        if (cancelled) return
        const map = {}
        entries.forEach(([id, p]) => { map[id] = p })
        setAllProgress(map)
      })
    return () => { cancelled = true }
  }, [user])

  const scopedItems = useMemo(() => {
    if (!collection) return []
    if (scopeSet === null) return collection.items
    return collection.items.filter(it => scopeSet.has(it.key))
  }, [collection, scopeSet])

  const persistScopeSet = async (newSetOrNull) => {
    setScopeSetState(newSetOrNull)
    if (newSetOrNull === null) {
      await clearScopeSet(user, collectionId)
    } else {
      await setScopeSet(user, collectionId, [...newSetOrNull])
    }
  }

  const toggleItemKeys = (keys, forceState) => {
    const current = scopeSet === null ? new Set() : new Set(scopeSet)
    const allCurrentlyIn = keys.every(k => current.has(k))
    const shouldAdd = forceState !== undefined ? forceState : !allCurrentlyIn
    keys.forEach(k => shouldAdd ? current.add(k) : current.delete(k))
    persistScopeSet(current)
  }

  const dueItems = useMemo(
    () => scopedItems.filter(it => isDue(progress[it.key])),
    [scopedItems, progress]
  )

  const openCollection = (id) => {
    setCollectionId(id)
    setSession(null)
    setFinished(false)
    setSessionMode('mixed')
  }

  const backToCollections = () => {
    setCollectionId(null)
    setSession(null)
    setFinished(false)
  }

  const startSession = () => {
    const due = shuffle(dueItems).slice(0, SESSION_SIZE)
    const qs = buildSession(due, scopedItems, collection, sessionMode)
    if (qs.length === 0) return
    setSession(qs)
    setIsPracticeSession(false)
    setQIndex(0)
    setSelected(null)
    setTypedAnswer('')
    setTypedSubmitted(false)
    setTypedCorrect(false)
    setVoiceResult(null)
    setVoiceError(null)
    setHasRecording(false)
    setLiveTranscript('')
    recordedBlobRef.current = null
    setOrderPicked([])
    setOrderSubmitted(false)
    setOrderCorrect(false)
    setResults({})
    setFinished(false)
  }

  // Rebuilds a fresh mini-session from just the items missed in the
  // session that's ending, using the full mixed-mode question pool
  // rather than replaying identical questions — reinforcement via a
  // different angle on the same item, not rote repetition of the
  // exact question that was just gotten wrong.
  const startMistakeReview = () => {
    const missedKeys = Object.entries(results).filter(([, allCorrect]) => !allCorrect).map(([key]) => key)
    const missedItems = scopedItems.filter(it => missedKeys.includes(it.key))
    if (missedItems.length === 0) return
    const qs = buildSession(missedItems, scopedItems, collection, 'mixed')
    if (qs.length === 0) return
    setSession(qs)
    setIsPracticeSession(true)
    setQIndex(0)
    setSelected(null)
    setTypedAnswer('')
    setTypedSubmitted(false)
    setTypedCorrect(false)
    setVoiceResult(null)
    setVoiceError(null)
    setHasRecording(false)
    setLiveTranscript('')
    recordedBlobRef.current = null
    setOrderPicked([])
    setOrderSubmitted(false)
    setOrderCorrect(false)
    setResults({})
    setFinished(false)
  }

  const currentQ = session ? session[qIndex] : null

  const recordResult = (itemKey, correct) => {
    setResults(prev => ({
      ...prev,
      [itemKey]: (prev[itemKey] ?? true) && correct,
    }))
  }

  const pick = (optionIndex) => {
    if (selected !== null) return
    setSelected(optionIndex)
    const correct = currentQ.options[optionIndex].correct
    recordResult(currentQ.itemKey, correct)
  }

  const submitTyped = () => {
    if (typedSubmitted) return
    const correct = normalizeArabic(typedAnswer) === normalizeArabic(currentQ.answer)
    setTypedCorrect(correct)
    setTypedSubmitted(true)
    recordResult(currentQ.itemKey, correct)
  }

  // ── 'order' question handlers (collection sequence, segment
  // reconstruction) — tap pieces into a sequence, undo the last tap,
  // check the final sequence against currentQ.correctOrder exactly.
  const pickPiece = (id) => {
    if (orderSubmitted || orderPicked.includes(id)) return
    setOrderPicked(prev => [...prev, id])
  }

  const undoLastPiece = () => {
    if (orderSubmitted) return
    setOrderPicked(prev => prev.slice(0, -1))
  }

  const submitOrder = () => {
    if (orderSubmitted || orderPicked.length !== currentQ.correctOrder.length) return
    const correct = orderPicked.every((id, i) => id === currentQ.correctOrder[i])
    setOrderCorrect(correct)
    setOrderSubmitted(true)
    // 'order' questions span several items (collection sequence) or
    // stand for one item split into pieces (segment reconstruction),
    // so every key in itemKeys gets the same result recorded, unlike
    // every other question type which only ever touches one.
    currentQ.itemKeys.forEach(key => recordResult(key, correct))
  }

  // Starts (or restarts) the live preview recognizer. A separate
  // function from startRecording because Chrome silently ends
  // SpeechRecognition after periods of silence even mid-session
  // (someone pausing to think, exactly the scenario earlier feedback
  // flagged) — onend below calls this again to keep the live preview
  // going for as long as actual recording continues, rather than the
  // preview just stopping partway through for no visible reason.
  const startLiveRecognition = () => {
    if (!liveSupported) return
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new Recognition()
    recognition.lang = 'ar-SA'
    recognition.continuous = true
    recognition.interimResults = true

    recognition.onresult = (event) => {
      let finalText = ''
      let interimText = ''
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) finalText += result[0].transcript + ' '
        else interimText += result[0].transcript
      }
      setLiveTranscript((finalText + interimText).trim())
    }

    recognition.onerror = (event) => {
      // 'no-speech' and 'aborted' fire constantly during normal
      // pauses — not real errors, don't surface them. Anything else
      // (e.g. 'not-allowed') just silently disables the live preview;
      // the actual MediaRecorder + server check path is unaffected.
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        console.error('Live transcription error:', event.error)
      }
    }

    recognition.onend = () => {
      if (isRecording) startLiveRecognition()
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err) {
      console.error('Could not start live transcription:', err)
    }
  }

  const stopLiveRecognition = () => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null // don't auto-restart on a deliberate stop
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
  }

  const startRecording = async () => {
    setVoiceError(null)
    setVoiceResult(null)
    setHasRecording(false)
    setLiveTranscript('')
    recordedBlobRef.current = null
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '')
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      audioChunksRef.current = []
      recorder.ondataavailable = e => { if (e.data.size > 0) audioChunksRef.current.push(e.data) }
      // FIX: this used to call checkRecitation() here immediately,
      // meaning the instant you tapped stop, that single take was
      // final — no way to discard a flubbed attempt (e.g. having to
      // back up mid-recitation to re-say a phrase) before it got
      // scored. Now stopping just ends capture; the person reviews
      // and explicitly chooses to submit or re-record.
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        recordedBlobRef.current = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        setHasRecording(true)
      }
      mediaRecorderRef.current = recorder
      recorder.start()
      setIsRecording(true)
      startLiveRecognition()
    } catch (err) {
      console.error('Microphone access failed:', err)
      setVoiceError('Could not access your microphone. Check your browser permissions, or type your answer instead.')
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
      stopLiveRecognition()
    }
  }

  // Discards the just-recorded take without submitting it for
  // checking, so a messy attempt never gets scored — the direct fix
  // for "going back to re-recite makes your answer wrong": now there
  // was never a wrong answer recorded in the first place, just a
  // discarded take.
  const discardRecording = () => {
    recordedBlobRef.current = null
    setHasRecording(false)
    setLiveTranscript('')
    setVoiceError(null)
  }

  const submitRecording = () => {
    if (recordedBlobRef.current) checkRecitation(recordedBlobRef.current)
  }

  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(String(reader.result).split(',')[1] || '')
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })

  const checkRecitation = async (blob) => {
    setVoiceChecking(true)
    try {
      const base64 = await blobToBase64(blob)
      const { data, error } = await supabase.functions.invoke('hifdh-voice-check', {
        body: {
          audio: base64,
          mimeType: blob.type || 'audio/webm',
          expectedText: currentQ.answer,
        },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      setVoiceResult({ correct: data.correct, transcript: data.transcript })
      setTypedCorrect(data.correct)
      setTypedSubmitted(true)
      recordResult(currentQ.itemKey, data.correct)
    } catch (err) {
      console.error('Voice check failed:', err)
      setVoiceError(err.message || 'Could not check your recitation. Try typing instead.')
    } finally {
      setVoiceChecking(false)
    }
  }

  const answered = selected !== null || typedSubmitted || orderSubmitted

  const next = () => {
    if (qIndex + 1 < session.length) {
      setQIndex(qIndex + 1)
      setSelected(null)
      setTypedAnswer('')
      setTypedSubmitted(false)
      setTypedCorrect(false)
      setVoiceResult(null)
      setVoiceError(null)
      setHasRecording(false)
      setLiveTranscript('')
      recordedBlobRef.current = null
      setOrderPicked([])
      setOrderSubmitted(false)
      setOrderCorrect(false)
    } else if (isPracticeSession) {
      // Deliberately no advanceBox/saveHifdhProgress here — see the
      // isPracticeSession state comment above for why a mistakes-review
      // round shouldn't touch the Leitner schedule.
      setFinished(true)
    } else {
      let updated = progress
      Object.entries(results).forEach(([key, allCorrect]) => {
        updated = advanceBox(updated, key, allCorrect)
      })
      setProgress(updated)
      setFinished(true)
      saveHifdhProgress(user, collectionId, updated).then(() => {
        setAllProgress(prev => ({ ...prev, [collectionId]: updated }))
      })
    }
  }

  const resetAll = async () => {
    if (!window.confirm(`Reset all ${collection.title} progress? This cannot be undone.`)) return
    localStorage.removeItem(`sual-hifdh-${collectionId}`)
    if (user) {
      const { error } = await supabase
        .from('hifdh_progress')
        .delete()
        .eq('user_id', user.id)
        .eq('collection_id', collectionId)
      if (error) console.error('Failed to clear remote hifdh progress:', error)
    }
    setProgress({})
    setAllProgress(prev => ({ ...prev, [collectionId]: {} }))
    setSession(null)
    setFinished(false)
  }

  if (!collection) {
    let totalDue = 0, totalItems = 0, totalStrong = 0, totalLearning = 0, bestId = null, bestDue = -1
    COLLECTIONS.forEach(c => {
      const p = allProgress[c.id] || {}
      const d = c.items.filter(it => isDue(p[it.key])).length
      totalDue += d
      totalItems += c.items.length
      c.items.forEach(it => {
        const e = p[it.key]
        if (e && e.box >= 3) totalStrong++
        else if (e) totalLearning++
      })
      if (d > bestDue) { bestDue = d; bestId = c.id }
    })
    const totalNew = totalItems - totalStrong - totalLearning
    const pct = n => (totalItems ? (n / totalItems) * 100 : 0)
    const minutes = Math.max(1, Math.round(totalDue / 2))
    return (
      <div className="page-content hifdh-page">
        <h1 className="hifdh-heading">Hifdh</h1>

        <div className="hifdh-review">
          <div className="hifdh-review-top">
            <div className="hifdh-review-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></svg>
            </div>
            <div className="hifdh-review-text">
              <div className="hifdh-review-title">Today's review</div>
              <div className="hifdh-review-sub">{totalDue > 0 ? `${totalDue} due · about ${minutes} minute${minutes === 1 ? '' : 's'}` : 'Nothing due. Come back tomorrow.'}</div>
            </div>
          </div>
          {bestId && totalDue > 0 && (
            <button className="hifdh-review-btn" onClick={() => openCollection(bestId)}>
              Start review
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          )}
        </div>

        <div className="hifdh-strength">
          <div className="hifdh-strength-head">
            <div className="hifdh-strength-title">Memory strength</div>
            <div className="hifdh-strength-count">{totalItems} items</div>
          </div>
          <div className="hifdh-strength-bar" aria-hidden="true">
            <span className="hifdh-strength-seg hifdh-strength-seg--new" style={{ width: `${pct(totalNew)}%` }} />
            <span className="hifdh-strength-seg hifdh-strength-seg--learning" style={{ width: `${pct(totalLearning)}%` }} />
            <span className="hifdh-strength-seg hifdh-strength-seg--strong" style={{ width: `${pct(totalStrong)}%` }} />
          </div>
          <div className="hifdh-strength-legend">
            <span><i className="hifdh-dot hifdh-dot--new" />{totalNew} new</span>
            <span><i className="hifdh-dot hifdh-dot--learning" />{totalLearning} learning</span>
            <span><i className="hifdh-dot hifdh-dot--strong" />{totalStrong} strong</span>
          </div>
        </div>

        <div className="hifdh-collections">
          {COLLECTIONS.map(c => {
            const p = allProgress[c.id] || {}
            const due = c.items.filter(it => isDue(p[it.key])).length
            const strong = c.items.filter(it => {
              const e = p[it.key]
              return e && e.box >= 3
            }).length
            const share = c.total ? (strong / c.total) * 100 : 0
            return (
              <button key={c.id} className="hifdh-collection-card" onClick={() => openCollection(c.id)}>
                <div className="hifdh-collection-row">
                  <div className="hifdh-collection-body">
                    <h3 className="hifdh-collection-title">{c.title}</h3>
                    <p className="hifdh-collection-stats">{strong} of {c.total} strong</p>
                  </div>
                  <span className="hifdh-collection-arabic arabic" lang="ar" dir="rtl">{c.arabicTitle}</span>
                </div>
                <div className="hifdh-collection-track"><div className="hifdh-collection-fill" style={{ width: `${share}%` }} /></div>
                <div className="hifdh-collection-foot">
                  <span className={`hifdh-pill ${due > 0 ? 'hifdh-pill--due' : 'hifdh-pill--ok'}`}>{due > 0 ? `${due} due` : 'All caught up'}</span>
                  <span className="hifdh-collection-open">Open</span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (session && finished) {
    const strong = Object.values(results).filter(Boolean).length
    const total = Object.keys(results).length
    const missedCount = total - strong
    return (
      <div className="page-content hifdh-page">
        <h1 className="page-title">{collection.title} Review</h1>
        <div className="hifdh-done card">
          {isPracticeSession && (
            <p style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--hf-warn)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
              Practice round — doesn't affect your review schedule
            </p>
          )}
          <div className="hifdh-done-icon">{strong === total ? '✓' : '↻'}</div>
          <h2 className="hifdh-done-title">
            {strong === total ? 'Ma shaa Allah — perfect review' : 'Review complete'}
          </h2>
          <p className="hifdh-done-score">{strong} of {total} {collection.itemNounPlural} held firm</p>
          <p className="hifdh-done-note">
            {strong === total
              ? `Strong ${collection.itemNounPlural} return after a longer gap. Keep the streak.`
              : `Weak ${collection.itemNounPlural} will return sooner. Repetition is the whole secret of hifdh.`}
          </p>
          <div className="hifdh-done-actions">
            <button className="hifdh-btn hifdh-btn--primary" onClick={() => setSession(null)}>
              Back to Overview
            </button>
            {missedCount > 0 && (
              <button className="hifdh-btn" onClick={startMistakeReview}>
                Review {missedCount} missed {missedCount === 1 ? collection.itemNoun : collection.itemNounPlural} →
              </button>
            )}
            {!isPracticeSession && dueItems.length > 0 && (
              <button className="hifdh-btn" onClick={startSession}>
                Review Again
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (session && currentQ) {
    const isTypedType = currentQ.type === 'complete' || currentQ.type === 'backward'
    const isOrderType = currentQ.type === 'order'

    return (
      <div className="page-content hifdh-page">
        <div className="hifdh-session-top">
          <button className="hifdh-quit" onClick={() => setSession(null)}>✕ End session</button>
          <span className="hifdh-progress-text">{qIndex + 1} / {session.length}</span>
        </div>
        <div className="hifdh-progress-bar">
          <div className="hifdh-progress-fill" style={{ width: `${((qIndex + 1) / session.length) * 100}%` }} />
        </div>

        <div className="hifdh-question card">
          <p className="hifdh-question-prompt">{currentQ.prompt}</p>
          {currentQ.arabicPrompt && (
            <p className="hifdh-question-arabic arabic">{currentQ.arabicPrompt}</p>
          )}
        </div>

        {isTypedType ? (
          <div className="hifdh-typed">
            <textarea
              className="hifdh-typed-input arabic"
              dir="rtl"
              rows={2}
              placeholder="اكتب البقية هنا..."
              value={typedAnswer}
              onChange={e => setTypedAnswer(e.target.value)}
              disabled={typedSubmitted}
            />

            {/* Voice recitation is offered for 'complete' only, not
                'backward'. hifdh-voice-check grades by word overlap
                (a set membership check), not word order — fine for
                'complete', where the point is "did you recall the
                right words," but backward recall's whole point is
                ORDER, and a set-based check would happily accept the
                words recited forward, defeating the drill. Typed
                answers are graded with an exact string comparison,
                so they stay order-sensitive; voice doesn't, so it's
                scoped out here rather than silently graded wrong. */}
            {voiceSupported && !typedSubmitted && currentQ.type === 'complete' && (
              <div style={{ marginTop: 10 }}>
                {voiceError && <p style={{ color: 'var(--hf-bad)', fontSize: '0.82rem', marginBottom: 6 }}>{voiceError}</p>}

                {hasRecording ? (
                  // Reviewing a stopped take before it's scored — this
                  // is the actual fix for "going back to re-recite
                  // makes your answer wrong": a flubbed attempt is
                  // discarded here, never submitted, never scored.
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <p style={{ fontSize: '0.82rem', color: 'var(--hf-text2)', width: '100%', margin: 0 }}>
                      Recording ready. Not happy with it? Re-record instead of submitting.
                    </p>
                    {liveTranscript && (
                      <p className="arabic" style={{ fontSize: '0.85rem', color: 'var(--hf-text2)', width: '100%', margin: '0 0 4px' }}>
                        Rough preview: {liveTranscript}
                      </p>
                    )}
                    <button className="hifdh-btn" onClick={discardRecording} disabled={voiceChecking}>
                      🔄 Re-record
                    </button>
                    <button className="hifdh-btn hifdh-btn--primary" onClick={submitRecording} disabled={voiceChecking}>
                      {voiceChecking ? 'Checking your recitation…' : '✓ Submit Recitation'}
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      className="hifdh-btn"
                      onClick={isRecording ? stopRecording : startRecording}
                      disabled={voiceChecking}
                    >
                      {isRecording ? '⏹ Stop Recording' : '🎤 Recite Instead'}
                    </button>
                    {isRecording && liveSupported && (
                      <p className="arabic" style={{ fontSize: '0.95rem', color: 'var(--hf-navy)', marginTop: 8, minHeight: '1.4em' }}>
                        {liveTranscript || '…'}
                      </p>
                    )}
                    {isRecording && !liveSupported && (
                      <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)', marginTop: 8 }}>
                        Listening… (live preview isn't available in this browser, but recording and checking still work)
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {currentQ.type === 'backward' && !typedSubmitted && (
              <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)', marginTop: 8 }}>
                Type only — order matters here, so voice recitation isn't checked for this drill yet.
              </p>
            )}

            {!typedSubmitted ? (
              <button
                className="hifdh-btn hifdh-btn--primary"
                onClick={submitTyped}
                disabled={typedAnswer.trim().length === 0}
                style={{ marginTop: 10 }}
              >
                Check
              </button>
            ) : (
              <div className={`hifdh-typed-feedback ${typedCorrect ? 'hifdh-typed-feedback--correct' : 'hifdh-typed-feedback--wrong'}`}>
                <p>{typedCorrect ? 'Correct — exact recall.' : 'Not quite. Here is the correct answer — words you missed are marked:'}</p>
                {!typedCorrect && (() => {
                  // Diffed against whichever attempt actually produced the
                  // wrong result: the transcript if this was a voice
                  // submission, otherwise what was typed. Highlighting the
                  // correct answer's OWN words (rather than the attempt's)
                  // keeps the passage readable in its real word order even
                  // when the attempt was badly out of order.
                  const attempt = voiceResult ? voiceResult.transcript : typedAnswer
                  const { correctDiff, extraCount } = diffWords(attempt, currentQ.answer)
                  return (
                    <>
                      <p className="arabic hifdh-typed-answer">
                        {correctDiff.map((d, idx) => (
                          <span
                            key={idx}
                            style={d.matched ? undefined : { color: 'var(--hf-bad)', fontWeight: 700, textDecoration: 'underline' }}
                          >
                            {d.word}{idx < correctDiff.length - 1 ? ' ' : ''}
                          </span>
                        ))}
                      </p>
                      {extraCount > 0 && (
                        <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)', marginTop: 4 }}>
                          Underlined words above are the ones you missed. You also {voiceResult ? 'said' : 'typed'} {extraCount} word{extraCount === 1 ? '' : 's'} that {extraCount === 1 ? "isn't" : "aren't"} part of this passage.
                        </p>
                      )}
                    </>
                  )
                })()}
                {voiceResult && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--hf-text2)', marginTop: 6 }}>
                    Heard: <span className="arabic">{voiceResult.transcript}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        ) : isOrderType ? (
          <div className="hifdh-order">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {currentQ.pieces.map(p => {
                const used = orderPicked.includes(p.id)
                return (
                  <button
                    key={p.id}
                    className="arabic"
                    onClick={() => pickPiece(p.id)}
                    disabled={used || orderSubmitted}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      border: '2px solid var(--hf-border)',
                      background: used ? 'var(--hf-surface2)' : 'var(--hf-surface)',
                      color: used ? 'var(--hf-text2)' : 'var(--hf-text)',
                      fontSize: '0.95rem',
                      opacity: used ? 0.5 : 1,
                      cursor: used || orderSubmitted ? 'default' : 'pointer',
                    }}
                  >
                    {p.text}
                  </button>
                )
              })}
            </div>

            <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--hf-text2)', marginBottom: 6 }}>
              Your order:
            </p>
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: 8, minHeight: 44,
              padding: 10, border: '1.5px dashed var(--hf-border)', borderRadius: 10, marginBottom: 10,
            }}>
              {orderPicked.length === 0 && (
                <span style={{ color: 'var(--hf-text2)', fontSize: '0.85rem' }}>Tap pieces above, in order</span>
              )}
              {orderPicked.map((id, i) => {
                const piece = currentQ.pieces.find(p => p.id === id)
                return (
                  <span key={id} className="arabic" style={{
                    padding: '6px 10px', borderRadius: 8, background: 'var(--hf-navy)', color: 'var(--hf-on-navy)', fontSize: '0.85rem',
                  }}>
                    {i + 1}. {piece?.text}
                  </span>
                )
              })}
            </div>

            {!orderSubmitted ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="hifdh-btn" onClick={undoLastPiece} disabled={orderPicked.length === 0}>
                  ↩ Undo
                </button>
                <button
                  className="hifdh-btn hifdh-btn--primary"
                  onClick={submitOrder}
                  disabled={orderPicked.length !== currentQ.pieces.length}
                >
                  Check
                </button>
              </div>
            ) : (
              <div className={`hifdh-typed-feedback ${orderCorrect ? 'hifdh-typed-feedback--correct' : 'hifdh-typed-feedback--wrong'}`}>
                <p>{orderCorrect ? 'Correct order!' : 'Not quite. Here is what you tapped, and the correct order below it:'}</p>
                {!orderCorrect && (
                  <>
                    <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--hf-text2)', marginTop: 8, marginBottom: 4 }}>
                      Your order (right position in green, wrong in red):
                    </p>
                    <div style={{ marginBottom: 10 }}>
                      {orderPicked.map((id, i) => {
                        const piece = currentQ.pieces.find(p => p.id === id)
                        const rightSpot = currentQ.correctOrder[i] === id
                        return (
                          <p
                            key={id}
                            className="arabic hifdh-typed-answer"
                            style={{ margin: '2px 0', color: rightSpot ? 'var(--hf-ok)' : 'var(--hf-bad)', fontWeight: rightSpot ? 400 : 700 }}
                          >
                            {i + 1}. {piece?.text}
                          </p>
                        )
                      })}
                    </div>
                    <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--hf-text2)', marginBottom: 4 }}>
                      Correct order:
                    </p>
                    <div>
                      {currentQ.correctOrder.map((id, i) => {
                        const piece = currentQ.pieces.find(p => p.id === id)
                        return (
                          <p key={id} className="arabic hifdh-typed-answer" style={{ margin: '2px 0' }}>
                            {i + 1}. {piece?.text}
                          </p>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="hifdh-options">
            {currentQ.options.map((opt, i) => {
              let cls = 'hifdh-option'
              if (selected !== null) {
                if (opt.correct) cls += ' hifdh-option--correct'
                else if (i === selected) cls += ' hifdh-option--wrong'
                else cls += ' hifdh-option--faded'
              }
              return (
                <button
                  key={i}
                  className={cls}
                  onClick={() => pick(i)}
                  disabled={selected !== null}
                >
                  <span className={currentQ.type === 'number' || currentQ.type === 'meta' ? '' : 'arabic'}>
                    {opt.text}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {answered && (
          <button className="hifdh-btn hifdh-btn--primary hifdh-next" onClick={next}>
            {qIndex + 1 < session.length ? 'Next →' : 'Finish Review'}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="page-content hifdh-page">
      <div className="hifdh-session-top">
        <button className="hifdh-quit" onClick={backToCollections}>← Collections</button>
      </div>
      <h1 className="page-title">{collection.title}</h1>
      <p className="page-subtitle">{collection.arabicTitle} — {collection.subtitle}</p>

      {progressLoading || scopeLoading ? (
        <div className="hifdh-alldone card"><p>Loading your progress…</p></div>
      ) : (
      <>
      <div className="hifdh-stats">
        <div className="hifdh-stat card">
          <span className="hifdh-stat-value">{collection.items.length}</span>
          <span className="hifdh-stat-label">{collection.itemNounPlural} loaded</span>
        </div>
        <div className="hifdh-stat card">
          <span className="hifdh-stat-value" style={{ color: dueItems.length > 0 ? 'var(--hf-warn)' : 'var(--hf-ok)' }}>
            {dueItems.length}
          </span>
          <span className="hifdh-stat-label">Due for review</span>
        </div>
        <div className="hifdh-stat card">
          <span className="hifdh-stat-value" style={{ color: 'var(--hf-ok)' }}>
            {scopedItems.filter(it => strengthOf(progress, it.key) === 'strong').length}
          </span>
          <span className="hifdh-stat-label">Strong</span>
        </div>
      </div>

      {(() => {
        const isQuranCollection = collection.id === 'quran-starter'
        const isUnrestricted = scopeSet === null
        const scopeCount = isUnrestricted ? collection.items.length : scopeSet.size

        const realSurah = (it) => parseInt(String(it.key).replace(/^q/, ''), 10)

        if (isQuranCollection) {
          const totalAyatOf = (it) => {
            const m = String(it.meta || '').match(/(\d+)\s*ayat/i)
            return m ? parseInt(m[1], 10) : 1
          }

          const juzGroups = {}
          collection.items.forEach(it => {
            const j = surahToJuz(realSurah(it))
            if (!juzGroups[j]) juzGroups[j] = []
            juzGroups[j].push(it)
          })
          const startJuzNumbers = Object.keys(juzGroups).map(Number).sort((a, b) => a - b)

          const juzRanges = startJuzNumbers.map(startJ => {
            const items = juzGroups[startJ]
            const endJ = Math.max(...items.map(it => ayahToJuz(realSurah(it), totalAyatOf(it))))
            return { startJ, endJ, items }
          })

          return (
            <div className="card" style={{ padding: '18px 20px', marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <p style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--hf-navy)' }}>
                  {isUnrestricted
                    ? 'Reviewing everything — scope not set yet'
                    : `${scopeCount} of ${collection.items.length} surahs marked memorized`}
                </p>
                {!isUnrestricted && (
                  <button
                    onClick={() => persistScopeSet(null)}
                    style={{ fontSize: '0.75rem', color: 'var(--hf-text2)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Reset — review everything
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {juzRanges.map(({ startJ, endJ, items }) => {
                  const keysInJuz = items.map(it => it.key)
                  const filled = !isUnrestricted && keysInJuz.every(k => scopeSet.has(k))
                  const label = endJ > startJ ? `Juz ${startJ}–${endJ}` : `Juz ${startJ}`
                  return (
                    <button
                      key={startJ}
                      onClick={() => toggleItemKeys(keysInJuz)}
                      title={endJ > startJ ? `Spans Juz ${startJ} through ${endJ} — tracked as one surah` : undefined}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: filled ? '2px solid var(--hf-ok)' : '2px solid var(--hf-border)',
                        background: filled ? 'var(--hf-ok-bg)' : 'var(--hf-surface2)',
                        color: filled ? 'var(--hf-ok)' : 'var(--hf-text2)',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      {filled ? '✓ ' : ''}{label}
                    </button>
                  )
                })}
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)' }}>
                Tap any Juz you've memorized — any combination, any order. Memorized Juz
                Amma first? Start there. Reviews and quiz distractors only draw from
                what's marked.
              </p>
            </div>
          )
        }

        const nums = collection.items.map(it => it.num)
        const minNum = nums.length ? Math.min(...nums) : 0
        const maxNum = nums.length ? Math.max(...nums) : 0
        const scopedNums = isUnrestricted
          ? []
          : collection.items.filter(it => scopeSet.has(it.key)).map(it => it.num)
        const sliderValue = isUnrestricted ? maxNum : (scopedNums.length ? Math.max(...scopedNums) : minNum - 1)
        const currentItem = collection.items.find(it => it.num === sliderValue)
        const label = sliderValue < minNum ? 'None yet' : (currentItem?.label || sliderValue)

        // Grouped by chapter when the collection's items carry one
        // (e.g. Umdatul-Ahkam's purification/prayer/... chapters) so
        // a ~430-item collection is scannable in sections rather than
        // one enormous flat grid of numbers. Collections without a
        // natural grouping (e.g. the 42 Hadith) fall back to a single
        // unlabeled group, so this works either way without assuming
        // every collection carries the same shape.
        const hasChapters = collection.items.some(it => it.chapter)
        const chipGroups = hasChapters
          ? Object.values(collection.items.reduce((acc, it) => {
              const key = it.chapter || 'other'
              if (!acc[key]) acc[key] = { chapter: key, items: [] }
              acc[key].items.push(it)
              return acc
            }, {}))
          : [{ chapter: null, items: collection.items }]

        return (
          <div className="card" style={{ padding: '18px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
              <p style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--hf-navy)' }}>
                Quick-fill up to: <span style={{ fontWeight: 800 }}>{label}</span>
              </p>
              <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)' }}>
                {scopeCount} of {collection.items.length} in scope
              </p>
            </div>
            <input
              type="range"
              min={minNum - 1}
              max={maxNum}
              value={sliderValue}
              onChange={e => {
                const v = Number(e.target.value)
                if (v >= maxNum) {
                  persistScopeSet(null)
                } else {
                  const keys = collection.items.filter(it => it.num <= v).map(it => it.key)
                  persistScopeSet(new Set(keys))
                }
              }}
              style={{ width: '100%', marginBottom: 16 }}
            />

            <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--hf-text2)', marginBottom: 8 }}>
              Or tap individual {collection.itemNounPlural} — any combination, any order, same as the Qur'an's Juz picker:
            </p>
            {chipGroups.map(group => {
              const groupKeys = group.items.map(it => it.key)
              const groupFilled = !isUnrestricted && groupKeys.every(k => scopeSet.has(k))
              return (
                <div key={group.chapter ?? 'flat'} style={{ marginBottom: 12 }}>
                  {group.chapter && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--hf-text)' }}>
                        {prettifyChapterSlug(group.chapter)}
                      </span>
                      <button
                        onClick={() => toggleItemKeys(groupKeys, !groupFilled)}
                        style={{ fontSize: '0.72rem', color: 'var(--hf-navy)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                      >
                        {groupFilled ? 'Clear chapter' : 'Mark whole chapter'}
                      </button>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {group.items.map(it => {
                      const filled = !isUnrestricted && scopeSet.has(it.key)
                      return (
                        <button
                          key={it.key}
                          onClick={() => toggleItemKeys([it.key])}
                          title={it.label}
                          style={{
                            minWidth: 30,
                            padding: '4px 7px',
                            borderRadius: 7,
                            border: filled ? '2px solid var(--hf-ok)' : '2px solid var(--hf-border)',
                            background: filled ? 'var(--hf-ok-bg)' : 'var(--hf-surface2)',
                            color: filled ? 'var(--hf-ok)' : 'var(--hf-text2)',
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            cursor: 'pointer',
                          }}
                        >
                          {it.num}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)', marginTop: 6 }}>
              Reviews, distractors, and the map below only draw from what's in scope.
            </p>
          </div>
        )
      })()}

      {dueItems.length > 0 && (
        <div className="card" style={{ padding: '16px 18px', marginBottom: 14 }}>
          <p style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--hf-text2)', marginBottom: 10 }}>
            Review Mode
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Object.entries(SESSION_MODES).map(([key, m]) => {
              const active = sessionMode === key
              return (
                <button
                  key={key}
                  onClick={() => setSessionMode(key)}
                  data-a11y-label={`${m.label}${active ? ', currently selected' : ''}. ${m.desc(collection)}`}
                  style={{
                    flex: '1 1 140px',
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: active ? '2px solid var(--hf-navy)' : '2px solid var(--hf-border)',
                    background: active ? 'var(--hf-surface)' : 'var(--hf-surface2)',
                    color: active ? 'var(--hf-navy)' : 'var(--hf-text2)',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {active ? '✓ ' : ''}{m.label}
                </button>
              )
            })}
          </div>
          <p style={{ fontSize: '0.78rem', color: 'var(--hf-text2)', marginTop: 8 }}>
            {SESSION_MODES[sessionMode].desc(collection)}
          </p>
        </div>
      )}

      {dueItems.length > 0 ? (
        <button className="hifdh-btn hifdh-btn--primary hifdh-start" onClick={startSession}>
          Start Review — {Math.min(dueItems.length, SESSION_SIZE)} {collection.itemNounPlural} →
        </button>
      ) : (
        <div className="hifdh-alldone card">
          <p>Nothing due right now. Every reviewed {collection.itemNoun} is resting until its next appearance, in shaa Allah.</p>
        </div>
      )}

      <h2 className="hifdh-section-title">Your Memorization Map</h2>
      <p className="hifdh-legend">
        <span><span className="hifdh-dot hifdh-dot--strong" /> Strong</span>
        <span><span className="hifdh-dot hifdh-dot--building" /> Building</span>
        <span><span className="hifdh-dot hifdh-dot--weak" /> Weak</span>
        <span><span className="hifdh-dot hifdh-dot--new" /> Not yet reviewed</span>
      </p>
      <div className="hifdh-map">
        {collection.items.map(it => {
          const outOfScope = scopeSet !== null && !scopeSet.has(it.key)
          return (
            <div
              key={it.key}
              className={`hifdh-map-cell hifdh-map-cell--${strengthOf(progress, it.key)}`}
              title={outOfScope ? `${it.label} — outside your memorization scope` : `${it.label} — ${it.meta}`}
              style={outOfScope ? { opacity: 0.25 } : undefined}
            >
              {it.num}
            </div>
          )
        })}
      </div>
      <p className="hifdh-coming">
        All {collection.items.length} {collection.itemNounPlural} are loaded. Reviews mix blanks, detail drills, order-reconstruction, and full-line recall typing — recognition alone won't carry you through.
      </p>
      </>
      )}

      <button className="hifdh-reset" onClick={resetAll}>Reset all progress</button>
    </div>
  )
}
