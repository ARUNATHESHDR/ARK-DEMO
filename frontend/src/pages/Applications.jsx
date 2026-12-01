import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Calendar,
  MapPin,
  RefreshCw,
  Search,
  Trash2,
  Briefcase,
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import {
  fetchApplications,
  updateJobApplication,
  deleteJobApplication,
} from '../api.js'

const STATUSES = [
  'Saved',
  'Applied',
  'Interview',
  'Assessment',
  'Offer',
  'Rejected',
  'Withdrawn',
]

const STATUS_COLORS = {
  Saved: { bg: '#566a941f', color: '#3b4e75' },
  Applied: { bg: '#6aaa3a22', color: '#3f7a1f' },
  Interview: { bg: '#e0a43a24', color: '#9c6710' },
  Assessment: { bg: '#7ba3a526', color: '#376163' },
  Offer: { bg: '#2f7a2f24', color: '#1f611f' },
  Rejected: { bg: '#d9573a1f', color: '#b63e24' },
  Withdrawn: { bg: '#8b8b8524', color: '#555550' },
}

function getSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  try {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

export default function Applications({ go }) {
  const [applications, setApplications] = useState([])
  const [counts, setCounts] = useState({})
  const [totalAll, setTotalAll] = useState(0)

  const [statusFilter, setStatusFilter] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [noteDrafts, setNoteDrafts] = useState({})
  const [savedNoteIds, setSavedNoteIds] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [savingNoteId, setSavingNoteId] = useState(null)
  const [expandedDesc, setExpandedDesc] = useState({})

  const loadApplications = async (nextStatus = statusFilter, nextQuery = searchQuery) => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchApplications({ status: nextStatus, q: nextQuery })
      const list = Array.isArray(res.applications) ? res.applications : []
      setApplications(list)
      setCounts(res.counts || {})
      setTotalAll(res.total_all ?? list.length)
      setNoteDrafts((prev) => {
        const next = { ...prev }
        for (const item of list) {
          if (!(item.id in next)) {
            next[item.id] = item.notes || ''
          }
        }
        return next
      })
    } catch (err) {
      setError(err.message || 'Failed to load applications.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadApplications(statusFilter, searchQuery)
  }, [statusFilter])

  const handleSearchSubmit = () => {
    loadApplications(statusFilter, searchQuery)
  }

  const handleResetFilters = () => {
    setStatusFilter('All')
    setSearchQuery('')
    loadApplications('All', '')
  }

  const handleUpdate = async (id, patch, markNoteSaved = false) => {
    if (markNoteSaved) {
      setSavingNoteId(id)
    } else {
      setBusyId(id)
    }
    setError('')
    try {
      const updated = await updateJobApplication(id, patch)
      setApplications((prev) => prev.map((a) => (a.id === id ? updated : a)))
      setNoteDrafts((prev) => ({ ...prev, [id]: updated.notes || '' }))
      if (markNoteSaved) {
        setSavedNoteIds((prev) => ({ ...prev, [id]: true }))
        setTimeout(() => {
          setSavedNoteIds((prev) => ({ ...prev, [id]: false }))
        }, 2000)
      }
      // Refresh counts & status filtering if status changed
      if (patch.status !== undefined) {
        await loadApplications(statusFilter, searchQuery)
      }
    } catch (err) {
      setError(err.message || 'Failed to update application.')
    } finally {
      if (markNoteSaved) {
        setSavingNoteId(null)
      } else {
        setBusyId(null)
      }
    }
  }

  const handleDelete = async (id) => {
    setBusyId(id)
    setError('')
    try {
      await deleteJobApplication(id)
      await loadApplications(statusFilter, searchQuery)
    } catch (err) {
      setError(err.message || 'Failed to delete application.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="pond pg">
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>APPLICATION TRACKER</h1>
          <span className="mcp-badge">
            <i /> {totalAll} saved job{totalAll === 1 ? '' : 's'} Â· SQLite persisted
          </span>
        </header>

        {/* Search & Status Filters */}
        <div className="ask" style={{ gap: '12px', padding: '12px 16px' }}>
          <div className="hk-bar" style={{ display: 'flex', padding: 0, border: 0, background: 'none', boxShadow: 'none' }}>
            <Search size={16} color="#8b8b85" style={{ flex: 'none' }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearchSubmit()}
              placeholder="Search saved jobs by title, company, location, or notes..."
              aria-label="Search saved applications"
            />
            <button
              type="button"
              className="pbtn dark"
              onClick={handleSearchSubmit}
              disabled={loading}
              style={{ padding: '6px 14px', fontSize: '12px' }}
            >
              {loading ? <RefreshCw size={13} className="spin" /> : 'Search'}
            </button>
            {(statusFilter !== 'All' || searchQuery.trim()) && (
              <button
                type="button"
                className="pbtn ghost"
                onClick={handleResetFilters}
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                Reset
              </button>
            )}
          </div>

          <div className="seg" role="group" aria-label="Filter applications by status">
            {['All', ...STATUSES].map((st) => {
              const count = st === 'All' ? totalAll : (counts[st] || 0)
              return (
                <button
                  key={st}
                  type="button"
                  className={statusFilter === st ? 'on' : ''}
                  onClick={() => setStatusFilter(st)}
                >
                  {st} ({count})
                </button>
              )
            })}
          </div>
        </div>

        {error && (
          <div
            className="ask"
            role="alert"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: '10px',
              borderColor: '#d9573a',
              color: '#b63e24',
              padding: '12px 16px',
            }}
          >
            <AlertCircle size={16} style={{ flex: 'none' }} />
            <span>{error}</span>
          </div>
        )}

        {loading && (
          <div className="ask empty" style={{ flexDirection: 'row', gap: '10px' }}>
            <RefreshCw size={16} className="spin" />
            <span>Loading saved applications...</span>
          </div>
        )}

        {!loading && applications.length === 0 && (
          <div className="ask empty" style={{ padding: '28px 20px', gap: '12px', textAlign: 'center' }}>
            <Briefcase size={24} color="#8b8b85" />
            {totalAll === 0 ? (
              <>
                <b style={{ color: '#111' }}>No saved applications yet</b>
                <small>
                  Search jobs in Job Discovery and click <b>Save Job</b> to start tracking statuses, dates, and notes.
                </small>
                <button
                  type="button"
                  className="pbtn dark"
                  onClick={() => go('jobs')}
                  style={{ alignSelf: 'center' }}
                >
                  Go to Job Discovery
                </button>
              </>
            ) : (
              <>
                <b style={{ color: '#111' }}>No applications match your filter</b>
                <small>Try switching the status filter or clearing the search box.</small>
                <button
                  type="button"
                  className="pbtn ghost"
                  onClick={handleResetFilters}
                  style={{ alignSelf: 'center' }}
                >
                  Reset Filters
                </button>
              </>
            )}
          </div>
        )}

        <div className="app-list">
          {applications.map((app) => {
            const url = getSafeUrl(app.job_url)
            const badge = STATUS_COLORS[app.status] || STATUS_COLORS.Saved
            const draft = noteDrafts[app.id] ?? app.notes ?? ''
            const noteChanged = draft !== (app.notes || '')
            const isExpanded = !!expandedDesc[app.id]

            return (
              <article key={app.id} className="ask app-card">
                <div className="between" style={{ flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <span className="plat" style={{ background: badge.bg, color: badge.color }}>
                        {app.status}
                      </span>
                      {app.source && <span className="chip soft">{app.source}</span>}
                      <small style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Calendar size={11} /> Saved {app.date_saved ? new Date(app.date_saved).toLocaleDateString() : 'â€”'}
                      </small>
                    </div>

                    <h3 style={{ margin: '4px 0', fontSize: '17px', color: '#111' }}>
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer" className="hk-title-link">
                          {app.job_title}
                        </a>
                      ) : (
                        app.job_title
                      )}
                    </h3>

                    <div className="meta" style={{ flexWrap: 'wrap', gap: '12px' }}>
                      <b style={{ color: '#222' }}>{app.company || 'Company not listed'}</b>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <MapPin size={12} /> {app.location || 'Location not specified'}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {url && (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pbtn ghost"
                        style={{ padding: '6px 10px', fontSize: '12px' }}
                      >
                        Open Listing <ArrowUpRight size={13} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="pbtn ghost"
                      onClick={() => handleDelete(app.id)}
                      disabled={busyId === app.id}
                      aria-label={`Remove ${app.job_title}`}
                      style={{ padding: '6px 10px', fontSize: '12px', color: '#b63e24' }}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                </div>

                {/* Controls: Status + Date Applied */}
                <div className="app-controls">
                  <label className="app-field">
                    <small>Application Status</small>
                    <select
                      value={app.status}
                      disabled={busyId === app.id}
                      aria-label={`Status for ${app.job_title}`}
                      onChange={(e) => handleUpdate(app.id, { status: e.target.value })}
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="app-field">
                    <small>Date Applied</small>
                    <input
                      type="date"
                      value={app.date_applied || ''}
                      disabled={busyId === app.id}
                      aria-label={`Date applied for ${app.job_title}`}
                      onChange={(e) => handleUpdate(app.id, { date_applied: e.target.value })}
                    />
                  </label>
                </div>

                {/* Notes */}
                <div style={{ display: 'grid', gap: '6px' }}>
                  <div className="between">
                    <small style={{ fontWeight: 600, color: '#555' }}>Notes</small>
                    <button
                      type="button"
                      className={`pbtn ${noteChanged ? 'dark' : 'ghost'}`}
                      disabled={savingNoteId === app.id || !noteChanged}
                      onClick={() => handleUpdate(app.id, { notes: draft }, true)}
                      style={{ padding: '4px 10px', fontSize: '11px' }}
                    >
                      {savedNoteIds[app.id] ? (
                        <>
                          <Check size={12} /> Notes Saved
                        </>
                      ) : savingNoteId === app.id ? (
                        'Saving...'
                      ) : (
                        'Save Notes'
                      )}
                    </button>
                  </div>
                  <textarea
                    className="app-notes"
                    rows={2}
                    value={draft}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))}
                    placeholder="Add interview prep notes, referral contact, salary range, or follow-up dates..."
                    aria-label={`Notes for ${app.job_title}`}
                  />
                </div>

                {/* Optional Job Description Preview */}
                {app.description && (
                  <div style={{ borderTop: '1px solid #ecece6', paddingTop: '8px' }}>
                    <button
                      type="button"
                      className="pbtn ghost"
                      onClick={() => setExpandedDesc((prev) => ({ ...prev, [app.id]: !isExpanded }))}
                      style={{ padding: '3px 8px', fontSize: '11px' }}
                    >
                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {isExpanded ? 'Hide Job Description' : 'Show Job Description'}
                    </button>
                    {isExpanded && (
                      <p style={{ margin: '8px 0 0', fontSize: '12px', lineHeight: 1.55, color: '#444' }}>
                        {app.description}
                      </p>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
