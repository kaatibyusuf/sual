import './WelcomeCarousel.css'

// Arabic wordmark written as escapes so no editor or terminal can mangle it.
const SUAL_AR = 'سُؤَال'

export default function WelcomeCarousel({ onDone }) {
  return (
    <div className="wc-page">
      <div className="wc-dots" aria-hidden="true">
        <span className="wc-dot wc-dot--on" />
        <span className="wc-dot" />
        <span className="wc-dot" />
      </div>

      <div className="wc-center">
        <div className="wc-mark arabic" lang="ar" dir="rtl">{SUAL_AR}</div>
        <div className="wc-name">SUAL</div>
        <h1 className="wc-title">Ask. Learn. Remember.</h1>
        <p className="wc-body">Authentic Islamic knowledge, one small step every day.</p>
      </div>

      <div className="wc-actions">
        <button className="wc-next" onClick={onDone}>
          Get started
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
        <button className="wc-secondary" onClick={onDone}>I already have an account</button>
        <p className="wc-legal">By continuing you agree to the Terms and Privacy Policy.</p>
      </div>
    </div>
  )
}
