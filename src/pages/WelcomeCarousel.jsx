import React from 'react'
import './WelcomeCarousel.css'

// First screen for a signed-out visitor, shown once per device.
// Both buttons end the welcome step and continue to the sign-in
// screen, where a visitor can create an account or sign in.
export default function WelcomeCarousel({ onDone }) {
  return (
    <div className="wc-page">
      <svg className="wc-bg" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id="wc-diamond" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M22 0L44 22L22 44L0 22Z" fill="none" stroke="rgba(133,204,255,0.09)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="390" height="844" fill="url(#wc-diamond)" />
        <g fill="#85CCFF">
          <circle cx="60" cy="120" r="1.8" /><circle cx="330" cy="90" r="1.5" /><circle cx="110" cy="260" r="1.3" />
          <circle cx="300" cy="300" r="1.8" /><circle cx="40" cy="340" r="1.2" />
        </g>
        <path d="M214 150A30 30 0 1 0 244 192A23 23 0 1 1 214 150Z" fill="#FFB347" />
        <g transform="translate(0,470)">
          <g fill="rgba(133,204,255,0.14)">
            <rect x="200" y="190" width="170" height="130" />
            <path d="M215 190a65 65 0 0 1 130 0z" />
            <rect x="278" y="108" width="4" height="30" />
            <rect x="180" y="120" width="16" height="200" /><path d="M180 120l8-26 8 26z" />
            <rect x="360" y="120" width="16" height="200" /><path d="M360 120l8-26 8 26z" />
          </g>
          <g fill="rgba(133,204,255,0.09)">
            <rect x="24" y="214" width="84" height="106" /><path d="M34 214a32 32 0 0 1 64 0z" />
            <rect x="118" y="190" width="12" height="130" /><path d="M118 190l6-18 6 18z" />
          </g>
        </g>
      </svg>

      <div className="wc-center">
        <div className="wc-mark arabic" lang="ar" dir="rtl">سُؤَال</div>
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
