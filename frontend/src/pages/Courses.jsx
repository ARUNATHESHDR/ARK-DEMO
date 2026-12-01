import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, ArrowUpRight, FileText, RefreshCw, BookOpen } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchCourses } from '../api.js'

const PLATFORM_COLOR = {
  Udemy: '#d9573a',
  Coursera: '#566a94',
  freeCodeCamp: '#6aaa3a',
  edX: '#e0a43a',
}

const SEED_KEY = 'ark_courses_seed'
const SOURCE_LABEL = { resume: 'your resume skill gaps', interview: 'your mock interview' }

// Skill gaps saved by the Resume page or the Mock Interview report (if the user came from there)
const readSeed = () => {
  try {
    const s = JSON.parse(localStorage.getItem(SEED_KEY) || 'null')
    if (!s || typeof s !== 'object') return null
    if (s.at && Date.now() - s.at > 6 * 60 * 60 * 1000) return null
    const areas = Array.isArray(s.areas)
      ? s.areas.map((a) => String(a).trim().slice(0, 80)).filter(Boolean).slice(0, 2)
      : []
    if (!areas.length) return null
    return {
      role: String(s.role || '').slice(0, 100),
      areas,
      source: SOURCE_LABEL[s.source] ? s.source : 'interview',
    }
  } catch { return null }
}

// "Big Data Processing (Spark/Hadoop)" -> "Big Data Processing" so the search works better
const cleanTopic = (t) =>
  String(t).replace(/\(.*?\)/g, ' ').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim()

export default function Courses() {
  const pond = useRef(null)
  usePond(pond)

  const seedRef = useRef(null)
  if (seedRef.current === null) seedRef.current = readSeed() || false
  const seed = seedRef.current || null
  const started = useRef(false)

  const [role, setRole] = useState(seed?.role || 'Full Stack / Backend Engineer')
  const [q, setQ] = useState('')
  const [f, setF] = useState('All')
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const loadCourses = async (terms, aimedRole = role) => {
    const list = (Array.isArray(terms) ? terms : [terms]).map((t) => String(t || '').trim()).filter(Boolean)
    if (!list.length) return
    setLoading(true)
    setError('')
    setCourses([])
    try {
      const all = []
      const seen = new Set()
      for (const t of list) {
        const res = await fetchCourses(cleanTopic(t), aimedRole)
        for (const c of res.courses || []) {
          if (c.url && !seen.has(c.url)) {
            seen.add(c.url)
            all.push({ ...c, forTopic: t })
          }
        }
        setCourses([...all])
      }
      if (!all.length) setError('No course links came back for this search. Try different keywords.')
    } catch (err) {
      console.error('Failed to load courses:', err)
      setError('Could not reach the course search. Make sure the backend is running on port 8000.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    try { localStorage.removeItem(SEED_KEY) } catch { /* ignore */ }
    loadCourses(seed ? seed.areas : [role], seed?.role || role)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtered = useMemo(
    () => courses.filter((c) => f === 'All' || c.platform?.toLowerCase() === f.toLowerCase()),
    [courses, f],
  )

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>COURSES & SKILLS</h1>
          <span className="mcp-badge">
            <i /> Course search · Coursera, Udemy, freeCodeCamp
          </span>
        </header>

        <div className="crow">
          <div className="ask rec" style={{ flex: 1, gridColumn: '1 / -1', width: '100%', maxWidth: 'none' }}>
            <header className="between">
              <b className="ttl">
                <FileText size={16} /> Skill Upgrading for Your Target Role
              </b>
              <span className="chip soft">{role}</span>
            </header>
            {seed && (
              <small style={{ display: 'block', marginTop: 6, color: '#555' }}>
                Courses for gaps from {SOURCE_LABEL[seed.source]}: {seed.areas.join(', ')}
              </small>
            )}
            <div style={{ marginTop: '10px', display: 'flex', gap: '8px' }}>
              <input
                className="f-in"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Target role: e.g. Backend Engineer, ML Engineer"
                style={{ flex: 1, padding: '6px 10px', borderRadius: '6px', border: '1px solid #ddd' }}
              />
              <button
                className="pbtn dark"
                onClick={() => loadCourses([q.trim() || role], role)}
                disabled={loading}
              >
                {loading ? <RefreshCw size={14} className="spin" /> : 'Find Tailored Courses'}
              </button>
            </div>
          </div>
        </div>

        <div className="ask hk-bar">
          <Search size={16} color="#8b8b85" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadCourses([q.trim() || role], role)}
            placeholder="Search courses by topic: System design, Docker, DSA, Go (Press Enter)..."
            aria-label="Search courses"
          />
          <div className="seg">
            {['All', 'Coursera', 'Udemy', 'freeCodeCamp'].map((p) => (
              <button key={p} className={p === f ? 'on' : ''} onClick={() => setF(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="ask empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <RefreshCw size={18} className="spin" /> Searching Coursera, Udemy and freeCodeCamp...
          </div>
        )}

        <div className="hgrid">
          {filtered.map((c, idx) => {
            const color = PLATFORM_COLOR[c.platform] || '#333'
            return (
              <a
                key={idx}
                className="ask hk"
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <div className="between">
                  <span className="plat" style={{ background: color + '1f', color }}>
                    {c.platform || 'Platform'}
                  </span>
                  <ArrowUpRight size={16} color="#8b8b85" />
                </div>
                <h3>{c.title}</h3>
                {c.forTopic && <div className="meta">Covers: {c.forTopic}</div>}
                <div className="hk-foot" style={{ marginTop: '12px' }}>
                  <span className="left" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <BookOpen size={14} /> Open on {c.platform}
                  </span>
                </div>
              </a>
            )
          })}
          {!loading && !filtered.length && (
            <div className="ask empty">{error || 'No courses to show. Try a different keyword or platform filter.'}</div>
          )}
        </div>
      </div>
    </section>
  )
}