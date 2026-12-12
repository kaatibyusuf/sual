import { useState, useCallback } from 'react';
import { SCREENS } from './index.js';

// Where each tappable label leads. Tabs work on every screen.
const TABS = { Today: 'Today', Learn: 'Learn', Practice: 'Practice', Spaces: 'Spaces', Me: 'Me' };
const GO = {
  Welcome: { 'Get started': 'Goal', 'I already have an account': 'Today' },
  Goal: { Continue: 'Today' },
  Today: { 'Start flashcards': 'Flashcards', Resume: 'Fiqh' },
  TodayDark: { 'Start flashcards': 'Flashcards', Resume: 'Fiqh' },
  Learn: { Disciplines: 'Learn' },
  Fiqh: { 'Continue lesson 5': 'Lesson' },
  Lesson: { 'Next question': 'Quiz' },
  Practice: { 'Start session': 'Flashcards' },
  Quiz: { Continue: 'Result' },
  Result: { 'Review 2 mistakes': 'Quiz', 'Back to Practice': 'Practice' },
  Flashcards: {},
  Hifdh: { 'Start review': 'Flashcards' },
  Prayer: {},
  Spaces: {},
  Me: {},
};
const ROW_LABELS = { Quiz: 'Quiz', Flashcards: 'Flashcards', Hifdh: 'Hifdh' };

export default function SualRedesign({ start = 'Welcome', frame = true }) {
  const [stack, setStack] = useState([start]);
  const current = stack[stack.length - 1];
  const Screen = SCREENS[current];

  const go = useCallback((to) => setStack((s) => (s[s.length - 1] === to ? s : [...s, to])), []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);

  const onClick = (e) => {
    const el = e.target.closest('a,button');
    if (!el) return;
    e.preventDefault();
    const aria = el.getAttribute('aria-label') || '';
    if (aria === 'Back' || aria === 'Close' || aria === 'Quit quiz') return back();
    const text = (el.textContent || '').trim();
    // tab bar: label text sits in the last child
    if (TABS[text]) return setStack([TABS[text]]);
    const to = (GO[current] || {})[text];
    if (to) return go(to);
    // list rows on Practice
    for (const label of Object.keys(ROW_LABELS)) {
      if (text.startsWith(label)) return go(ROW_LABELS[label]);
    }
  };

  const phone = (
    <div onClick={onClick} style={{ width: 390, minHeight: 844, background: '#fff', position: 'relative', overflowX: 'hidden', cursor: 'default' }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Amiri&family=Inter:wght@400;500;600;700&display=swap');
      .sual-redesign button{font-family:inherit;cursor:pointer}.sual-redesign a{cursor:pointer;text-decoration:none !important}`}</style>
      <div className="sual-redesign"><Screen /></div>
    </div>
  );
  if (!frame) return phone;
  return (
    <div style={{ minHeight: '100vh', background: '#e9edf2', display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', maxWidth: 390, justifyContent: 'center', font: '600 12px Inter,system-ui' }}>
          {Object.keys(SCREENS).map((k) => (
            <button key={k} onClick={(e) => { e.stopPropagation(); setStack([k]); }}
              style={{ padding: '6px 10px', borderRadius: 999, border: '1px solid #b9cfe0', background: k === current ? '#094570' : '#fff', color: k === current ? '#fff' : '#094570' }}>{k}</button>
          ))}
        </div>
        <div style={{ boxShadow: '0 8px 30px rgba(9,69,112,.18)', borderRadius: 24, overflow: 'hidden' }}>{phone}</div>
      </div>
    </div>
  );
}
