// Quiz questions the person saves as flashcards. Kept on this device and
// shown in Flashcards as an extra deck called "My cards".
const KEY = 'sual-saved-cards'

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function write(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* storage full or blocked */ }
}

// Stable id from the question text, so saving the same question twice
// does not make two cards.
export function cardIdFor(text) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return `q-${h.toString(36)}`
}

export function isCardSaved(id) {
  return read().some(c => c.id === id)
}

// Adds the card if missing, removes it if present. Returns true if it is
// saved afterwards.
export function toggleSavedCard(card) {
  const list = read()
  const at = list.findIndex(c => c.id === card.id)
  if (at >= 0) {
    list.splice(at, 1)
    write(list)
    return false
  }
  write([...list, { ...card, kind: 'question' }])
  return true
}

// The deck shown in Flashcards, or null if nothing is saved yet.
export function getSavedDeck() {
  const cards = read()
  if (cards.length === 0) return null
  return { id: 'my-cards', name: 'My cards', arabicName: 'بطاقاتي', icon: '★', cards }
}
