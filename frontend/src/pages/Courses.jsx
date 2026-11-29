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

export default function Courses() {
  const pond = useRef(null)
  usePond(pond)

  const [role, setRole] = useState('Full Stack / Backend Engineer')
  const [q, setQ] = useState('')
  const [f, setF] = useState('All')
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(false)

  const loadCourses = async (searchTerm = '', aimedRole = role) => {
    setLoading(true)
    try {
      const res = await fetchCourses(searchTerm || 'System Design DSA Python React', aimedRole)
      if (res.courses && Array.isArray(res.courses)) {
        setCourses(res.courses)
      }
    } catch (err) {
      console.error('Failed to load courses:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCourses()
  }, [])

  const filtered = useMemo(() => {
    return courses.filter((c) => {
      const matchP = f === 'All' || c.platform?.toLowerCase() === f.toLowerCase()
      const matchQ = !q.trim() || c.title?.toLowerCase().includes(q.toLowerCase())
      return matchP && matchQ
    })
  }, [courses, f, q])

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>COURSES & SKILLS</h1>
          <span className="mcp-badge">
            <i /> Live Learning Agent · Coursera, Udemy, freeCodeCamp
          </span>
        </header>

        <div className="crow">
          <div className="ask rec" style={{ flex: 1 }}>
            <header className="between">
              <b className="ttl">
                <FileText size={16} /> Skill Upgrading for Your Target Role
              </b>
              <span className="chip soft">{role}</span>
            </header>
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
                onClick={() => loadCourses(q, role)}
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
            onKeyDown={(e) => e.key === 'Enter' && loadCourses(q, role)}
            placeholder="Search all courses by topic: System design, Docker, DSA, Go (Press Enter)..."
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
            <RefreshCw size={18} className="spin" /> Researcher Agent is finding verified courses and certifications...
          </div>
        )}

        <div className="hgrid">
          {filtered.map((c, idx) => {
            const color = PLATFORM_COLOR[c.platform] || '#333'
            return (
              <a
                key={idx}
                className="ask hk"
                href={c.url || `https://www.google.com/search?q=${encodeURIComponent(c.title)}`}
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
                <div className="meta">
                  {c.level || 'Intermediate'} · {c.hours || 20} hours
                </div>
                <div className="hk-foot" style={{ marginTop: '12px' }}>
                  <span className="left" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <BookOpen size={14} /> Recommended Skill Fill
                  </span>
                </div>
              </a>
            )
          })}
          {!loading && !filtered.length && (
            <div className="ask empty">No courses found matching criteria. Try searching a different keyword.</div>
          )}
        </div>
      </div>
    </section>
  )
}
