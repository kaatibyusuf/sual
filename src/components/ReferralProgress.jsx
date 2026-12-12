import React, { useState, useEffect } from 'react'
import { fetchReferralStatus, markCongratsSeen } from '../lib/referralStatus.js'
import './ReferralProgress.css'
import { copyText } from '../lib/copyText.js'

export default function ReferralProgress({ user }) {
  const [status, setStatus] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!user) return
    fetchReferralStatus(user.id).then(setStatus)
  }, [user])

  const dismissCongrats = async () => {
    await markCongratsSeen(user.id)
    setStatus(s => ({ ...s, shouldShowCongrats: false }))
  }

  const copyLink = async () => {
    const ok = await copyText(referralLink)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      alert('Could not copy automatically. Please select and copy the link manually.')
    }
  }

  if (!status) return null

  const referralLink = status.referralCode ? `https://app.usesual.com/?ref=${status.referralCode}` : null
  const progress = Math.min(status.referralCount, 30)

  return (
    <div className="ref-card">
      {status.shouldShowCongrats && (
        <div className="ref-congrats">
          <p className="ref-congrats-title">🎉 Mabrook! You've referred 30 people.</p>
          <p className="ref-congrats-text">You've been granted a free month of Spaces, enjoy it.</p>
          <button className="ref-congrats-btn" onClick={dismissCongrats}>Got it</button>
        </div>
      )}

      <h3 className="ref-title">Your Referrals</h3>
      <p className="ref-sub">
        {status.rewardClaimed
          ? 'You\'ve already earned your one-time free month for reaching 30 referrals.'
          : `Refer 30 people to earn a free month of Spaces. ${30 - status.referralCount} to go.`}
      </p>

      <div className="ref-bar"><div className="ref-bar-fill" style={{ width: `${(progress / 30) * 100}%` }} /></div>
      <p className="ref-count">{status.referralCount} / 30 referred</p>

      {referralLink && !status.rewardClaimed && (
        <div className="ref-link-row">
          <input className="ref-link-input" readOnly value={referralLink} />
          <button className={`ref-copy-btn ${copied ? 'ref-copy-btn--done' : ''}`} onClick={copyLink}>
            {copied ? '✓ Copied' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  )
}
