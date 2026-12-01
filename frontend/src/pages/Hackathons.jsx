import { useEffect, useRef, useState } from 'react'
import { Search, ArrowUpRight, Calendar, MapPin, RefreshCw } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchHackathons } from '../api.js'

export default function Hackathons() {
  const pond = useRef(null)
  usePond(pond)

  const [q, setQ] = useState('')
  const [location, setLocation] = useState('')
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchLimit, setSearchLimit] = useState(24)
  const initialSearchStarted = useRef(false)

  const loadHackathons = async (searchTerm = q, preferredLocation = location) => {
    const searchLocation = preferredLocation.trim()
    setLoading(true)
    setError('')
    try {
      const res = await fetchHackathons(searchTerm.trim(), searchLocation)
      setEvents(Array.isArray(res.events) ? res.events : [])
      setSearchLimit(Number(res.search_limit_per_source) || 24)
    } catch (err) {
      console.error('Failed to load hackathons:', err)
      setEvents([])
      setError(err.message || 'Could not load hackathon listings. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (initialSearchStarted.current) return
    initialSearchStarted.current = true
    loadHackathons('', '')
  }, [])

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>FIND HACKATHONS</h1>
          <span className="mcp-badge">
            <i /> Live hackathon listings
          </span>
        </header>

        <div className="ask hk-bar">
          <div className="hk-field">
            <Search size={16} color="#8b8b85" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadHackathons()}
              placeholder="Optional topic (e.g. AI, climate tech)"
              aria-label="Search hackathons by topic"
            />
          </div>
          <div className="hk-field hk-location-field">
            <MapPin size={16} color="#8b8b85" />
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadHackathons()}
              placeholder="Optional city (e.g. Bengaluru)"
              aria-label="Preferred hackathon location"
              maxLength={120}
            />
          </div>
          <button
            className="pbtn dark"
            style={{ padding: '6px 12px', fontSize: '13px' }}
            onClick={() => loadHackathons()}
            disabled={loading}
          >
            {loading ? <RefreshCw size={14} className="spin" /> : 'Refresh listings'}
          </button>
        </div>

        <div className="toolc solo">
          <i />
          <span>
            <b>{location.trim() ? 'Local-only results' : 'Worldwide results'}</b>
            {' '}{location.trim() || 'Across supported hackathon sites'}
            <em>
              → {events.length} opportunities shown
              {location.trim() && ` · Checked up to ${searchLimit} listings per site`}
            </em>
          </span>
        </div>

        {loading && (
          <div className="ask empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <RefreshCw size={18} className="spin" />
            {location.trim()
              ? ` Searching extra pages for local in-person and hybrid listings in ${location}...`
              : ' Loading current hackathon listings...'}
          </div>
        )}

        <div className="hgrid">
          {events.map((e) => (
            <a
              key={`${e.platform}-${e.url}`}
              className="ask hk"
              href={e.url || '#'}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="between">
                <ArrowUpRight size={16} color="#8b8b85" />
              </div>
              <h3>{e.name}</h3>
              <div className="meta">
                <Calendar size={13} />
                {e.dates || 'Check event page'}
              </div>
              <div className="meta">
                <MapPin size={13} />
                {e.location ? `${e.location} · ${e.mode || 'In-person'}` : e.mode || 'Check event page'}
              </div>
              {e.snippet && <p className="hk-snippet">{e.snippet}</p>}
              <div className="hk-foot">
                <div>
                  <small>Prize pool</small>
                  <big style={{ color: '#111', fontSize: '15px' }}>{e.prize || 'See event page'}</big>
                </div>
                <span className="left">{e.left || 'Open'}</span>
              </div>
              <div className="tags">
                {(e.tags || ['Technology', 'Open Theme']).slice(0, 4).map((t, index) => (
                  <span key={`${t}-${index}`}>{t}</span>
                ))}
              </div>
            </a>
          ))}
          {!loading && error && (
            <div className="ask empty" role="alert">{error}</div>
          )}
          {!loading && !error && !events.length && (
            <div className="ask empty">
              {location.trim()
                ? `No local hackathons were found after checking up to ${searchLimit} listings per site. This does not cover every listing; try another city or clear the location.`
                : 'No hackathons found. Try a different topic or refresh the listings.'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
