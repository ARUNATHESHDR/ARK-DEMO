import { useEffect, useRef, useState } from 'react'
import Mountain from '../components/Mountain.jsx'
import usePond from '../hooks/usePond.js'
import { fetchTrackerProgress } from '../api.js'

const DIFF = { Easy: '#6aaa3a', Medium: '#e0a43a', Hard: '#d9573a' }

export default function Progress() {
  const pond = useRef(null)
  usePond(pond)

  // Load cached handles or start blank for new user
  const [handles, setHandles] = useState(() => {
    try {
      const saved = localStorage.getItem('ark_handles')
      return saved ? JSON.parse(saved) : { github_username: '', leetcode_username: '', hackerrank_username: '', codechef_username: '' }
    } catch {
      return { github_username: '', leetcode_username: '', hackerrank_username: '', codechef_username: '' }
    }
  })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [syncedAt, setSyncedAt] = useState('not synced yet')

  const loadStats = async (h = handles) => {
    if (!h.github_username && !h.leetcode_username && !h.hackerrank_username && !h.codechef_username) {
      return
    }
    setLoading(true)
    try {
      localStorage.setItem('ark_handles', JSON.stringify(h))
      const res = await fetchTrackerProgress(h)
      setData(res)
      setSyncedAt(new Date().toLocaleTimeString())
    } catch (err) {
      console.error('Failed to sync progress:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (handles.github_username || handles.leetcode_username) {
      loadStats()
    }
  }, [])

  const gh = data?.github || {}
  const lc = data?.leetcode || {}
  const hr = data?.hackerrank || {}

  const sites = [
    {
      name: 'GitHub',
      label: 'Public Repos',
      done: gh.public_repos || 0,
      total: Math.max(gh.public_repos || 1, 50),
      color: '#566a94',
      sub: `${gh.followers || 0} followers · ${gh.top_repos?.length || 0} top repos`,
    },
    {
      name: 'LeetCode',
      label: 'Solved',
      done: lc.total_solved || 0,
      total: 500,
      color: '#d9573a',
      sub: `Easy: ${lc.easy || 0} | Med: ${lc.medium || 0} | Hard: ${lc.hard || 0}`,
    },
    {
      name: 'HackerRank',
      label: 'Badges',
      done: hr.badge_count || (hr.badges?.length || 0),
      total: 10,
      color: '#6aaa3a',
      sub: hr.badges?.map((b) => b.badge).slice(0, 3).join(', ') || 'Connected',
    },
  ]

  const topRepos = gh.top_repos || []

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>YOUR CLIMB</h1>
          <span className="mcp-badge">
            <i /> live Code Mode SDK · {loading ? 'fetching live stats...' : `synced at ${syncedAt}`}
          </span>
        </header>

        {/* Live Username Controls */}
        <div className="ask cx s3" style={{ padding: '16px', marginBottom: '20px' }}>
          <header className="between">
            <b>Connected Profiles</b>
            <button className="pbtn dark" onClick={() => loadStats()} disabled={loading}>
              {loading ? 'Querying SDK...' : 'Refresh Live Data'}
            </button>
          </header>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginTop: '12px' }}>
            <div>
              <small>GitHub Username</small>
              <input
                className="f-in"
                value={handles.github_username}
                onChange={(e) => setHandles({ ...handles, github_username: e.target.value })}
                placeholder="e.g. torvalds"
                style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #ddd' }}
              />
            </div>
            <div>
              <small>LeetCode Username</small>
              <input
                className="f-in"
                value={handles.leetcode_username}
                onChange={(e) => setHandles({ ...handles, leetcode_username: e.target.value })}
                placeholder="e.g. neal_wu"
                style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #ddd' }}
              />
            </div>
            <div>
              <small>HackerRank Username</small>
              <input
                className="f-in"
                value={handles.hackerrank_username}
                onChange={(e) => setHandles({ ...handles, hackerrank_username: e.target.value })}
                placeholder="optional"
                style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #ddd' }}
              />
            </div>
          </div>
        </div>

        <div className="pgrid">
          {sites.map((s) => (
            <div className="ask cx" key={s.name}>
              <small>{s.name} · {s.label}</small>
              <big style={{ color: '#111' }}>
                {s.done}<em>/ {s.total}</em>
              </big>
              <div className="bar">
                <i style={{ width: Math.min(100, (s.done / s.total) * 100) + '%', background: s.color }} />
              </div>
              <small style={{ color: '#666', marginTop: '4px' }}>{s.sub}</small>
            </div>
          ))}

          {/* AI Code Mode Assessment */}
          <div className="ask cx s3 beige">
            <header className="between">
              <b>AI Engineer Assessment & Action Plan</b>
              <span className="chip soft">ARK Code Mode Analysis</span>
            </header>
            <p style={{ marginTop: '10px', lineHeight: '1.6', color: '#222' }}>
              {data?.ai_analysis || 'Analyzing code and algorithm profiles across connected endpoints...'}
            </p>
          </div>

          <div className="ask mtn-card s3">
            <header className="between">
              <b>Mastery route</b>
              <span className="hint">Interactive Mountain Skill Ascent</span>
            </header>
            <div className="mtn-wrap"><Mountain fit interactive /></div>
          </div>

          {/* Live GitHub Repos */}
          <div className="ask cx s3">
            <small>Active GitHub Projects (Live API)</small>
            <ul className="solves" style={{ marginTop: '10px' }}>
              {topRepos.length > 0 ? (
                topRepos.map((r) => (
                  <li key={r.name}>
                    <span className="nm">
                      {r.name} <small>★ {r.stars} · {r.language}</small>
                    </span>
                    <small style={{ maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {r.description || 'Public repository'}
                    </small>
                  </li>
                ))
              ) : (
                <li><span>No public repositories found for this username.</span></li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
