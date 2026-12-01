import { useRef, useState } from 'react'
import {
  Search,
  ArrowUpRight,
  MapPin,
  RefreshCw,
  Upload,
  FileText,
  Sparkles,
  AlertCircle,
} from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchJobs, discoverJobsFromResume } from '../api.js'

const SOURCE_HOMEPAGES = new Set([
  'himalayas.app',
  'www.himalayas.app',
  'arbeitnow.com',
  'www.arbeitnow.com',
  'jobicy.com',
  'www.jobicy.com',
])

function getValidPostingUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  try {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || host === '127.0.0.1') return null
    const path = parsed.pathname.replace(/^\/+|\/+$/g, '')
    if (!path && !parsed.search) return null
    if (SOURCE_HOMEPAGES.has(host) && !path && !parsed.search) return null
    return parsed.toString()
  } catch {
    return null
  }
}

export default function Jobs() {
  const pond = useRef(null)
  const fileInputRef = useRef(null)
  usePond(pond)

  const [keyword, setKeyword] = useState('')
  const [location, setLocation] = useState('')
  const [remoteOnly, setRemoteOnly] = useState(false)

  const [resumeFile, setResumeFile] = useState(null)
  const [profile, setProfile] = useState(null)
  const [mode, setMode] = useState('keyword') // 'keyword' | 'resume'

  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [hasSearched, setHasSearched] = useState(false)

  const searchByKeyword = async () => {
    if (!keyword.trim() && !location.trim() && !remoteOnly) {
      setError('Enter a keyword, location, or enable Remote only to search.')
      return
    }

    setMode('keyword')
    setProfile(null)
    setLoading(true)
    setError('')
    setInfoMessage('')
    setJobs([])
    setHasSearched(true)

    try {
      const res = await fetchJobs({
        keyword: keyword.trim(),
        location: location.trim(),
        remote_only: remoteOnly,
        skills: [],
        preferences: [],
        limit: 20,
      })
      setJobs(Array.isArray(res) ? res : res.jobs || [])
    } catch (err) {
      setError(err.message || 'Failed to fetch jobs.')
    } finally {
      setLoading(false)
    }
  }

  const runResumeMatch = async (fileToUse = resumeFile) => {
    if (!fileToUse) {
      setError('Please select your original resume PDF or text file first.')
      return
    }

    setMode('resume')
    setLoading(true)
    setError('')
    setInfoMessage('')
    setJobs([])
    setProfile(null)
    setHasSearched(true)

    try {
      const formData = new FormData()
      formData.append('file', fileToUse)
      formData.append('location', location.trim())
      formData.append('remote_only', String(remoteOnly))
      formData.append('limit', '20')

      const res = await discoverJobsFromResume(formData)
      setProfile(res.profile || null)
      setJobs(Array.isArray(res.jobs) ? res.jobs : [])
      if (res.message) {
        setInfoMessage(res.message)
      }
    } catch (err) {
      setError(err.message || 'Failed to parse resume and match jobs.')
    } finally {
      setLoading(false)
    }
  }

  const onPickResume = (selected) => {
    if (!selected) return
    setResumeFile(selected)
    runResumeMatch(selected)
  }

  const onDropResume = (e) => {
    e.preventDefault()
    const dropped = e.dataTransfer.files?.[0]
    if (dropped) onPickResume(dropped)
  }

  const skillsList = profile?.technical_skills || []
  const keywordsList = (profile?.keywords || []).filter((k) => !skillsList.includes(k))

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>FIND JOBS</h1>
          <span className="mcp-badge">
            <i /> Live Job Discovery · Keyword & Original Resume Match
          </span>
        </header>

        {/* Feature 1: Keyword-Based Job Search */}
        <div className="ask hk-bar">
          <Search size={16} color="#8b8b85" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && searchByKeyword()}
            placeholder="Search roles or skills, e.g. Python, Data Analyst, Frontend..."
            aria-label="Search jobs"
          />

          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && searchByKeyword()}
            placeholder="Location (optional)"
            aria-label="Job location"
          />

          <button
            type="button"
            className={`pbtn ${remoteOnly ? 'dark' : 'ghost'}`}
            onClick={() => setRemoteOnly((prev) => !prev)}
            style={{ padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' }}
          >
            {remoteOnly ? 'Remote ✓' : 'Remote only'}
          </button>

          <button
            type="button"
            className="pbtn dark"
            style={{ padding: '6px 14px', fontSize: '13px', whiteSpace: 'nowrap' }}
            onClick={searchByKeyword}
            disabled={loading}
          >
            {loading && mode === 'keyword' ? <RefreshCw size={14} className="spin" /> : 'Search'}
          </button>
        </div>

        {/* Feature 2: Original Resume-Based Job Discovery */}
        <div
          className="ask"
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDropResume}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '12px 16px',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onPickResume(f)
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 280px' }}>
            <FileText size={16} color="#d9573a" style={{ flex: 'none' }} />
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <b style={{ fontSize: '13px', color: '#111' }}>
                Match by Original Resume (PDF or TXT)
              </b>
              <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {resumeFile
                  ? `Selected: ${resumeFile.name} (${(resumeFile.size / 1024).toFixed(1)} KB)`
                  : 'Upload your original resume to extract skills and rank matching live jobs.'}
              </small>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="pbtn ghost"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              style={{ padding: '6px 12px', fontSize: '12px' }}
            >
              <Upload size={13} /> {resumeFile ? 'Change Resume' : 'Upload Resume'}
            </button>

            {resumeFile && (
              <button
                type="button"
                className="pbtn dark"
                onClick={() => runResumeMatch(resumeFile)}
                disabled={loading}
                style={{ padding: '6px 12px', fontSize: '12px' }}
              >
                {loading && mode === 'resume' ? (
                  <>
                    <RefreshCw size={13} className="spin" /> Matching...
                  </>
                ) : (
                  <>
                    <Sparkles size={13} /> Match Jobs
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Status Bar */}
        <div className="toolc solo">
          <i />
          <span>
            <b>{mode === 'resume' ? 'Resume Profile Matcher' : 'Job Discovery Agent'}</b>{' '}
            {mode === 'resume'
              ? 'extracts your resume skills & ranks live job postings'
              : 'searches live job sources'}
            <em>→ {jobs.length} opportunities found</em>
          </span>
        </div>

        {/* Extracted Resume Profile Card */}
        {mode === 'resume' && profile && (
          <div className="ask beige" style={{ gap: '10px', padding: '14px 16px' }}>
            <div className="between" style={{ flexWrap: 'wrap' }}>
              <b style={{ fontSize: '13px', color: '#111' }}>Extracted Resume Profile</b>
              <span className="chip soft">
                {skillsList.length} skill{skillsList.length === 1 ? '' : 's'} detected
              </span>
            </div>

            {skillsList.length > 0 && (
              <div className="tags ok">
                {skillsList.map((skill) => (
                  <span key={skill}>{skill}</span>
                ))}
              </div>
            )}

            {keywordsList.length > 0 && (
              <div className="tags">
                {keywordsList.map((kw) => (
                  <span key={kw}>{kw}</span>
                ))}
              </div>
            )}

            {(profile.experience?.length > 0 || profile.projects?.length > 0 || profile.education?.length > 0) && (
              <div style={{ display: 'grid', gap: '4px', fontSize: '12px', color: '#444', borderTop: '1px solid #deded8', paddingTop: '8px' }}>
                {profile.experience?.[0] && (
                  <div>
                    <b>Experience:</b> {profile.experience[0]}
                  </div>
                )}
                {profile.projects?.[0] && (
                  <div>
                    <b>Projects:</b> {profile.projects[0]}
                  </div>
                )}
                {profile.education?.[0] && (
                  <div>
                    <b>Education:</b> {profile.education[0]}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Loading / Error / Info States */}
        {loading && (
          <div className="ask empty" style={{ flexDirection: 'row', gap: '10px' }}>
            <RefreshCw size={16} className="spin" />
            <span>
              {mode === 'resume'
                ? 'Extracting resume profile and ranking matching live jobs...'
                : 'Searching live job sources...'}
            </span>
          </div>
        )}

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

        {infoMessage && !error && (
          <div className="ask empty" style={{ padding: '14px 16px' }}>
            {infoMessage}
          </div>
        )}

        {/* Results Grid */}
        <div className="hgrid">
          {jobs.map((job, idx) => {
            const postingUrl = getValidPostingUrl(job.url || job.job_url)
            const CardTag = postingUrl ? 'a' : 'div'
            const cardProps = postingUrl
              ? {
                  href: postingUrl,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                }
              : {
                  'aria-disabled': true,
                  style: { cursor: 'default', opacity: 0.85 },
                }

            return (
              <CardTag
                key={`${job.title || 'job'}-${job.company || 'co'}-${idx}`}
                className="ask hk"
                {...cardProps}
              >
                <div className="between">
                  <span className="plat">
                    {job.source || job.company || 'Job'}
                  </span>
                  {postingUrl ? (
                    <ArrowUpRight size={16} color="#8b8b85" />
                  ) : (
                    <small>Posting link unavailable</small>
                  )}
                </div>

                <h3>{job.title || job.role || 'Untitled Role'}</h3>

                <div className="meta">
                  <MapPin size={13} />
                  {job.location || (job.remote ? 'Remote' : 'Location not specified')}
                </div>

                {job.match_score != null && (
                  <div className="meta" style={{ fontWeight: 700, color: '#2f7a2f' }}>
                    Match score: {Math.round(job.match_score)}%
                  </div>
                )}

                {(job.matched_skills?.length > 0 || job.matched_keywords?.length > 0) && (
                  <div className="tags ok">
                    {(job.matched_skills || []).map((skill) => (
                      <span key={`sk-${skill}`}>{skill}</span>
                    ))}
                    {(job.matched_keywords || []).map((kw) => (
                      <span key={`kw-${kw}`} style={{ background: 'var(--beige)', color: '#444' }}>
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                <div className="hk-foot">
                  <div style={{ minWidth: 0 }}>
                    <small>Company</small>
                    <big style={{ color: '#111', fontSize: '18px', display: 'block' }}>
                      {job.company || 'Company not listed'}
                    </big>
                  </div>
                  <span className="left">{job.remote ? 'Remote' : 'Open'}</span>
                </div>
              </CardTag>
            )
          })}

          {!loading && !error && !jobs.length && (
            <div className="ask empty">
              {hasSearched
                ? 'No matching jobs found. Try a broader keyword, clear location filters, or upload a different resume.'
                : 'Search by keyword above or upload your original resume to discover matching jobs.'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
