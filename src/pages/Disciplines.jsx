import React from 'react'
import { Link } from 'react-router-dom'
import { DISCIPLINES, KNOWLEDGE_BASE, BEGINNER_DISCIPLINE_IDS } from '../data/knowledge.js'
import { DISCIPLINE_ICONS } from '../components/disciplineIcons.jsx'
import './Disciplines.css'

// Each discipline gets one hue from a fixed set, by position.
const HUES = ['sky', 'amber', 'mint', 'lilac', 'rose', 'teal', 'slate', 'sand']

export default function Disciplines({ userLevel = 'beginner' }) {
  const isBeginner = userLevel === 'beginner'
  const visibleDisciplines = isBeginner
    ? DISCIPLINES.filter(d => BEGINNER_DISCIPLINE_IDS.includes(d.id))
    : DISCIPLINES
  const hiddenCount = DISCIPLINES.length - visibleDisciplines.length
  const levelLabel = userLevel.charAt(0).toUpperCase() + userLevel.slice(1)

  return (
    <div className="page-content disciplines-page">
      <header className="disciplines-header">
        <div>
          <h1 className="disciplines-title">Learn</h1>
          <p className="disciplines-subtitle">
            The Islamic sciences, each a door to understanding the deen. Choose one to begin.
          </p>
        </div>
        <span className="disciplines-level">{levelLabel}</span>
      </header>

      <div className="disciplines-grid">
        {visibleDisciplines.map((d) => {
          const qaCount = (KNOWLEDGE_BASE[d.id] || []).length
          const hue = HUES[DISCIPLINES.findIndex(x => x.id === d.id) % HUES.length]
          return (
            <Link key={d.id} to={`/discipline/${d.id}`} className={`disciplines-card disciplines-card--${hue}`}>
              <div className="disciplines-card-top">
                <span className="disciplines-card-icon">{DISCIPLINE_ICONS[d.icon]}</span>
                <span className="disciplines-card-arabic arabic" lang="ar">{d.arabicName}</span>
              </div>
              <h2 className="disciplines-card-name">{d.name}</h2>
              <p className="disciplines-card-desc">{d.description}</p>
              {qaCount > 0 && <span className="disciplines-card-count">{qaCount} Q&amp;As</span>}
            </Link>
          )
        })}
      </div>

      {isBeginner && hiddenCount > 0 && (
        <p className="disciplines-more">
          {hiddenCount} more {hiddenCount === 1 ? 'discipline opens' : 'disciplines open'} at higher levels. You can change your level in Me.
        </p>
      )}
    </div>
  )
}
