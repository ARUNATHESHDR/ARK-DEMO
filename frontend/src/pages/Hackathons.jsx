import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, ArrowUpRight, Calendar, MapPin, RefreshCw } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchHackathons } from '../api.js'

const PLATFORM_COLORS = {
  Devpost: '#d9573a',
  Devfolio: '#6aaa3a',
  Unstop: '#566a94',
  Other: '#444444',
}

export default function Hackathons() {
  const pond = useRef(null)
  usePond(pond)

  const [q, setQ] = useState('')
  const [src, setSrc] = useState('All')
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(false)

  const loadHackathons = async (searchTerm = '') => {
    setLoading(true)
    try {
      const res = await fetchHackathons(searchTerm || 'technology AI Web3')
      if (res.events && Array.isArray(res.events)) {
        setEvents(res.events)
      }
    } catch (err) {
      console.error('Failed to load hackathons:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadHackathons()
  }, [])

  const filtered = useMemo(() => {
    return events.filter((e) => {
      const matchSrc = src === 'All' || e.platform?.toLowerCase() === src.toLowerCase()
      const matchQ =
        !q.trim() ||
        (e.name + ' ' + (e.mode || '') + ' ' + (e.tags ? e.tags.join(' ') : '')).toLowerCase().includes(q.toLowerCase())
      return matchSrc && matchQ
    })
  }, [events, q, src])

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>FIND HACKATHONS</h1>
          <span className="mcp-badge">
            <i /> Live Discovery Agent · Devpost, Devfolio, Unstop
          </span>
        </header>

        <div className="ask hk-bar">
          <Search size={16} color="#8b8b85" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadHackathons(q)}
            placeholder="Search upcoming hackathons (Press Enter to search live web)…"
            aria-label="Search hackathons"
          />
          <button
            className="pbtn dark"
            style={{ padding: '6px 12px', fontSize: '13px' }}
            onClick={() => loadHackathons(q)}
            disabled={loading}
          >
            {loading ? <RefreshCw size={14} className="spin" /> : 'Search Web'}
          </button>
          <div className="seg">
            {['All', 'Devpost', 'Devfolio', 'Unstop'].map((p) => (
              <button key={p} className={p === src ? 'on' : ''} onClick={() => setSrc(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="toolc solo">
          <i />
          <span>
            <b>Live Researcher Skill</b> web_search(query="{q || 'upcoming hackathons 2026'}")
            <em>→ {filtered.length} live opportunities</em>
          </span>
        </div>

        {loading && (
          <div className="ask empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <RefreshCw size={18} className="spin" /> Researcher Agent is searching the web across hackathon platforms...
          </div>
        )}

        <div className="hgrid">
          {filtered.map((e, idx) => {
            const color = PLATFORM_COLORS[e.platform] || PLATFORM_COLORS.Other
            return (
              <a
                key={idx}
                className="ask hk"
                href={e.url || '#'}
                target="_blank"
                rel="noopener noreferrer"
              >
                <div className="between">
                  <span className="plat" style={{ background: color + '1f', color }}>
                    {e.platform || 'Hackathon'}
                  </span>
                  <ArrowUpRight size={16} color="#8b8b85" />
                </div>
                <h3>{e.name}</h3>
                <div className="meta">
                  <Calendar size={13} />
                  {e.dates || 'Upcoming'}
                </div>
                <div className="meta">
                  <MapPin size={13} />
                  {e.mode || 'Online'}
                </div>
                <div className="hk-foot">
                  <div>
                    <small>Prize pool</small>
                    <big style={{ color: '#111' }}>{e.prize || 'Prizes & Awards'}</big>
                  </div>
                  <span className="left">{e.left || 'Open'}</span>
                </div>
                <div className="tags">
                  {(e.tags || ['Technology', 'Open Theme']).map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </a>
            )
          })}
          {!loading && !filtered.length && (
            <div className="ask empty">No hackathons match that search. Try another query like 'AI' or 'Web'.</div>
          )}
        </div>
      </div>
    </section>
  )
}
