import { useState } from 'react'
import '../styles/PortalScaffold.css'

const PLACEHOLDER_CHAPTERS = [
  {
    id: 'preamble',
    titleEn: '1. Introduction & Objectives',
    titleGu: '૧. પ્રસ્તાવના અને ઉદ્દેશ્યો',
    summaryEn: 'Vision, mission, and core values of the community organization.',
    summaryGu: 'સમાજ સંસ્થાના મુખ્ય ઉદ્દેશ્યો, વિઝન અને મૂલ્યો.'
  },
  {
    id: 'membership',
    titleEn: '2. Membership Rules',
    titleGu: '૨. સભ્યપદના નિયમો',
    summaryEn: 'Eligibility, registration process, member rights, and responsibilities.',
    summaryGu: 'સભ્ય બનવા માટેની પાત્રતા, નોંધણી પ્રક્રિયા, અધિકારો અને ફરજો.'
  },
  {
    id: 'committee',
    titleEn: '3. Committee & Governance',
    titleGu: '૩. કારોબારી સમિતિ અને સંચાલન',
    summaryEn: 'Roles of trustees, executive committee, meetings, and quorum rules.',
    summaryGu: 'ટ્રસ્ટીઓ, કારોબારી સમિતિ, મીટિંગ અને કોરમના નિયમો.'
  },
  {
    id: 'social-customs',
    titleEn: '4. Social & Cultural Guidelines',
    titleGu: '૪. સામાજિક અને સાંસ્કૃતિક નિયમો',
    summaryEn: 'Community guidelines for social ceremonies, welfare support, and harmony.',
    summaryGu: 'સામાજિક પ્રસંગો, સહાય અને સમાજ એકતા માટેના માર્ગદર્શક નિયમો.'
  },
  {
    id: 'elections',
    titleEn: '5. Election & Amendment Rules',
    titleGu: '૫. ચૂંટણી અને સુધારાના નિયમો',
    summaryEn: 'Election procedures, voter eligibility, and constitution amendment process.',
    summaryGu: 'ચૂંટણી પ્રક્રિયા, મતદાર પાત્રતા અને બંધારણ સુધારાની પદ્ધતિ.'
  }
]

export default function BandharanPage({ lang = 'en', onBack }) {
  const [activeChapterId, setActiveChapterId] = useState(PLACEHOLDER_CHAPTERS[0].id)
  const [search, setSearch] = useState('')
  const [fontScale, setFontScale] = useState(1)

  const filteredChapters = PLACEHOLDER_CHAPTERS.filter((ch) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      ch.titleEn.toLowerCase().includes(q) ||
      ch.titleGu.toLowerCase().includes(q) ||
      ch.summaryEn.toLowerCase().includes(q) ||
      ch.summaryGu.toLowerCase().includes(q)
    )
  })

  const activeChapter =
    filteredChapters.find((c) => c.id === activeChapterId) || filteredChapters[0] || null

  return (
    <div className="portal-page">
      <div className="portal-container">
        <header className="portal-hero">
          <div className="portal-hero-left">
            <div className="portal-hero-icon">📜</div>
            <div>
              <h1 className="portal-hero-title">
                {lang === 'en' ? 'Bandharan — Social Rule Book' : 'બંધારણ — સામાજિક નિયમ પુસ્તિકા'}
              </h1>
              <p className="portal-hero-sub">
                {lang === 'en'
                  ? 'Official community constitution, bylaws, and social guidelines organized chapter by chapter.'
                  : 'સમાજનું અધિકૃત બંધારણ અને સામાજિક નિયમો — પ્રકરણ મુજબ સરળ વાંચન માટે.'}
              </p>
            </div>
          </div>

          <div className="portal-hero-actions">
            <span className="portal-pill">
              {lang === 'en' ? 'Structure Ready' : 'માળખું તૈયાર છે'}
            </span>
            {onBack && (
              <button type="button" className="portal-btn-secondary" onClick={onBack}>
                ← {lang === 'en' ? 'Back to Home' : 'મુખ્ય પેજ'}
              </button>
            )}
          </div>
        </header>

        <section className="portal-toolbar">
          <input
            type="text"
            className="portal-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Search chapters or rules (e.g., membership, election)...'
                : 'પ્રકરણ અથવા નિયમ શોધો (દા.ત. સભ્યપદ, ચૂંટણી)...'
            }
          />
          <div className="portal-font-controls" aria-label="Text size controls">
            <button
              type="button"
              className="portal-font-btn"
              onClick={() => setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))}
              title="Decrease text size"
            >
              A−
            </button>
            <button
              type="button"
              className="portal-font-btn"
              onClick={() => setFontScale(1)}
              title="Reset text size"
            >
              A
            </button>
            <button
              type="button"
              className="portal-font-btn"
              onClick={() => setFontScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))))}
              title="Increase text size"
            >
              A+
            </button>
          </div>
        </section>

        <section className="portal-split">
          <aside className="portal-chapter-list" aria-label="Chapters">
            {filteredChapters.map((ch) => (
              <button
                key={ch.id}
                type="button"
                className={`portal-chapter-btn${activeChapter?.id === ch.id ? ' is-active' : ''}`}
                onClick={() => setActiveChapterId(ch.id)}
              >
                {lang === 'en' ? ch.titleEn : ch.titleGu}
              </button>
            ))}
          </aside>

          <article className="portal-card" style={{ fontSize: `${fontScale}rem` }}>
            {activeChapter ? (
              <>
                <div className="portal-card-header">
                  <h2 className="portal-card-title" style={{ fontSize: `${1.15 * fontScale}rem` }}>
                    {lang === 'en' ? activeChapter.titleEn : activeChapter.titleGu}
                  </h2>
                  <span className="portal-tag">
                    {lang === 'en' ? 'Draft Slot' : 'ડ્રાફ્ટ'}
                  </span>
                </div>
                <p className="portal-card-desc" style={{ fontSize: `${0.95 * fontScale}rem` }}>
                  {lang === 'en' ? activeChapter.summaryEn : activeChapter.summaryGu}
                </p>
                <div className="portal-placeholder-box" style={{ marginTop: 8 }}>
                  <strong>
                    {lang === 'en'
                      ? 'Official Rule Text & PDF Download Slot'
                      : 'અધિકૃત નિયમો અને PDF ડાઉનલોડ વિભાગ'}
                  </strong>
                  <p className="portal-card-desc">
                    {lang === 'en'
                      ? 'Add your actual Bandharan clauses, amendment dates, and signed PDF here in the next step.'
                      : 'આગળના તબક્કામાં અહીં તમારા સમાજના બંધારણની વિગતો, સુધારા તારીખ અને PDF ઉમેરવામાં આવશે.'}
                  </p>
                </div>
              </>
            ) : (
              <p className="portal-card-desc">
                {lang === 'en' ? 'No matching chapter found.' : 'કોઈ પ્રકરણ મળ્યું નથી.'}
              </p>
            )}
          </article>
        </section>
      </div>
    </div>
  )
}
