import { useEffect, useRef, useState } from 'react'
import {
  Search,
  ArrowUpRight,
  MapPin,
  RefreshCw,
  Upload,
  FileText,
  Sparkles,
  AlertCircle,
  Plus,
  X,
  RotateCcw,
  Archive,
  SlidersHorizontal,
  Bookmark,
  BookmarkCheck,
} from 'lucide-react'
import usePond from '../hooks/usePond.js'
import {
  fetchJobs,
  discoverJobsFromResume,
  discoverJobsFromVault,
  fetchResumeHistory,
  fetchApplications,
  saveJobApplication,
} from '../api.js'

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

function mergeTerms(existingTags, rawText) {
  const combined = [...existingTags]
  const seen = new Set(combined.map((t) => t.toLowerCase()))
  for (const part of (rawText || '').split(',')) {
    const clean = part.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      combined.push(clean)
    }
  }
  return combined
}

export default function Jobs() {
  const pond = useRef(null)
  const fileInputRef = useRef(null)
  const requestIdRef = useRef(0)
  usePond(pond)

  const [keyword, setKeyword] = useState('')
  const [skillTags, setSkillTags] = useState([])
  const [searchedTerms, setSearchedTerms] = useState([])
  const [location, setLocation] = useState('')
  const [remoteOnly, setRemoteOnly] = useState(false)

  const [resumeFile, setResumeFile] = useState(null)
  const [vaultResumes, setVaultResumes] = useState([])
  const [vaultLoading, setVaultLoading] = useState(true)
  const [vaultError, setVaultError] = useState('')
  const [selectedVaultId, setSelectedVaultId] = useState('')
  const [vaultModalOpen, setVaultModalOpen] = useState(false)
  const [activeVaultResume, setActiveVaultResume] = useState(null)

  const [profile, setProfile] = useState(null)
  const [mode, setMode] = useState('keyword') // 'keyword' | 'resume' | 'vault'

  const [jobs, setJobs] = useState([])
  const [breakdownJob, setBreakdownJob] = useState(null)
  const [savedKeys, setSavedKeys] = useState(new Set())
  const [savingUrl, setSavingUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [hasSearched, setHasSearched] = useState(false)

  const normalizeJobUrl = (u) => (u || '').trim().replace(/\/+$/, '').toLowerCase()
  const makeTitleCompanyKey = (title, company) =>
    `${(title || '').trim().toLowerCase()}::${(company || '').trim().toLowerCase()}`

  const loadSavedApplications = async () => {
    try {
      const data = await fetchApplications()
      const keys = new Set()
      for (const app of data.applications || []) {
        if (app.job_url) keys.add(normalizeJobUrl(app.job_url))
        if (app.job_title && app.company) keys.add(makeTitleCompanyKey(app.job_title, app.company))
      }
      setSavedKeys(keys)
    } catch {
      // Ignore silent preload failure; Save Job handles errors explicitly
    }
  }

  useEffect(() => {
    if (!breakdownJob) return
    const onKey = (e) => {
      if (e.key === 'Escape') setBreakdownJob(null)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [breakdownJob])

  const loadVaultResumes = async () => {
    setVaultLoading(true)
    setVaultError('')
    try {
      const data = await fetchResumeHistory()
      setVaultResumes(Array.isArray(data) ? data : [])
    } catch (err) {
      setVaultError(err.message || 'Could not load resumes from Tailored Vault.')
    } finally {
      setVaultLoading(false)
    }
  }

  useEffect(() => {
    loadVaultResumes()
    loadSavedApplications()
  }, [])

  const isJobSaved = (job, postingUrl) => {
    if (postingUrl && savedKeys.has(normalizeJobUrl(postingUrl))) return true
    if (job?.title && job?.company && savedKeys.has(makeTitleCompanyKey(job.title, job.company))) return true
    return false
  }

  const handleSaveJob = async (job) => {
    const postingUrl = getValidPostingUrl(job.url || job.job_url)
    if (!postingUrl) {
      setError('Cannot save a job without a valid external posting URL.')
      return
    }
    const normUrl = normalizeJobUrl(postingUrl)
    setSavingUrl(normUrl)
    setError('')
    try {
      await saveJobApplication({
        job_title: job.title || job.role || 'Untitled Role',
        company: job.company || '',
        job_url: postingUrl,
        source: job.source || '',
        location: job.location || (job.remote ? 'Remote' : ''),
        description: job.description || '',
        status: 'Saved',
      })
      setSavedKeys((prev) => {
        const next = new Set(prev)
        next.add(normUrl)
        if (job.title && job.company) next.add(makeTitleCompanyKey(job.title, job.company))
        return next
      })
    } catch (err) {
      if (err.status === 409) {
        setSavedKeys((prev) => {
          const next = new Set(prev)
          next.add(normUrl)
          return next
        })
      } else {
        setError(err.message || 'Failed to save job to Application Tracker.')
      }
    } finally {
      setSavingUrl('')
    }
  }

  const handleKeywordChange = (value) => {
    if (value.includes(',')) {
      const segments = value.split(',')
      const remainder = segments.pop() ?? ''
      const completed = segments.join(',')
      if (completed.trim()) {
        setSkillTags((prev) => mergeTerms(prev, completed))
      }
      setKeyword(remainder.trimStart())
    } else {
      setKeyword(value)
    }
  }

  const removeSkillTag = (tagToRemove) => {
    setSkillTags((prev) => prev.filter((t) => t !== tagToRemove))
  }

  const handleKeywordKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (keyword.trim()) {
        setSkillTags((prev) => mergeTerms(prev, keyword))
        setKeyword('')
      } else {
        searchByKeyword()
      }
    } else if (e.key === 'Backspace' && !keyword && skillTags.length > 0) {
      setSkillTags((prev) => prev.slice(0, -1))
    }
  }

  const clearAll = () => {
    requestIdRef.current += 1
    setKeyword('')
    setSkillTags([])
    setSearchedTerms([])
    setLocation('')
    setRemoteOnly(false)
    setResumeFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setSelectedVaultId('')
    setActiveVaultResume(null)
    setProfile(null)
    setMode('keyword')
    setJobs([])
    setBreakdownJob(null)
    setLoading(false)
    setError('')
    setInfoMessage('')
    setHasSearched(false)
  }

  const searchByKeyword = async () => {
    const terms = mergeTerms(skillTags, keyword)
    if (terms.length === 0 && !location.trim() && !remoteOnly) {
      setError('Enter one or more skills/keywords, a location, or enable Remote only to search.')
      return
    }

    if (keyword.includes(',')) {
      setSkillTags(terms)
      setKeyword('')
    }

    const reqId = ++requestIdRef.current
    setMode('keyword')
    setProfile(null)
    setActiveVaultResume(null)
    setSearchedTerms(terms)
    setLoading(true)
    setError('')
    setInfoMessage('')
    setJobs([])
    setBreakdownJob(null)
    setHasSearched(true)

    try {
      const res = await fetchJobs({
        keyword: terms.length === 1 ? terms[0] : '',
        location: location.trim(),
        remote_only: remoteOnly,
        skills: terms,
        preferences: [],
        limit: 20,
      })
      if (reqId !== requestIdRef.current) return
      setJobs(Array.isArray(res) ? res : res.jobs || [])
    } catch (err) {
      if (reqId !== requestIdRef.current) return
      setError(err.message || 'Failed to fetch jobs.')
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  const runResumeMatch = async (fileToUse = resumeFile) => {
    if (!fileToUse) {
      setError('Please select your original resume PDF first.')
      return
    }

    const reqId = ++requestIdRef.current
    setMode('resume')
    setSelectedVaultId('')
    setActiveVaultResume(null)
    setLoading(true)
    setError('')
    setInfoMessage('')
    setJobs([])
    setBreakdownJob(null)
    setProfile(null)
    setSearchedTerms([])
    setHasSearched(true)

    try {
      const formData = new FormData()
      formData.append('file', fileToUse)
      formData.append('location', location.trim())
      formData.append('remote_only', String(remoteOnly))
      formData.append('limit', '20')

      const res = await discoverJobsFromResume(formData)
      if (reqId !== requestIdRef.current) return
      setProfile(res.profile || null)
      setJobs(Array.isArray(res.jobs) ? res.jobs : [])
      if (res.message) {
        setInfoMessage(res.message)
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return
      setError(err.message || 'Failed to parse resume and match jobs.')
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  const runVaultMatch = async (idToUse = selectedVaultId) => {
    const parsedId = Number(idToUse)
    if (!idToUse || Number.isNaN(parsedId)) {
      setError('Please select a saved resume from Tailored Vault first.')
      return
    }

    const reqId = ++requestIdRef.current
    setMode('vault')
    setResumeFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setActiveVaultResume(null)
    setLoading(true)
    setError('')
    setInfoMessage('')
    setJobs([])
    setBreakdownJob(null)
    setProfile(null)
    setSearchedTerms([])
    setHasSearched(true)

    try {
      const res = await discoverJobsFromVault({
        resume_id: parsedId,
        location: location.trim(),
        remote_only: remoteOnly,
        limit: 20,
      })
      if (reqId !== requestIdRef.current) return
      setActiveVaultResume(res.vault_resume || null)
      setProfile(res.profile || null)
      setJobs(Array.isArray(res.jobs) ? res.jobs : [])
      if (res.message) {
        setInfoMessage(res.message)
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return
      setError(err.message || 'Failed to process Tailored Vault resume.')
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  const onSelectVaultResume = (e) => {
    const nextId = e.target.value
    setSelectedVaultId(nextId)
    if (nextId) {
      runVaultMatch(nextId)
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

        {/* Feature 1: Keyword & Multi-Skill Job Search */}
        <div className="ask" style={{ gap: '8px', padding: '12px 16px' }}>
          <div className="hk-bar" style={{ display: 'flex', padding: 0, border: 0, background: 'none', boxShadow: 'none' }}>
            <Search size={16} color="#8b8b85" style={{ flex: 'none' }} />
            <div className="skill-input-wrap">
              {skillTags.map((tag) => (
                <span key={tag} className="skill-tag">
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeSkillTag(tag)}
                    aria-label={`Remove ${tag}`}
                    title={`Remove ${tag}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              <input
                value={keyword}
                onChange={(e) => handleKeywordChange(e.target.value)}
                onKeyDown={handleKeywordKeyDown}
                placeholder={
                  skillTags.length > 0
                    ? 'Add another skill (Enter or comma)...'
                    : 'Skills or roles, e.g. Python, SQL, Power BI...'
                }
                aria-label="Search jobs by skills or keywords"
              />
            </div>

            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && searchByKeyword()}
              placeholder="Location (optional)"
              aria-label="Job location"
              style={{ flex: '0 1 170px' }}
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

            <button
              type="button"
              className="pbtn ghost"
              onClick={clearAll}
              title="Clear all keywords, filters, resume, and results"
              style={{ padding: '6px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}
            >
              <RotateCcw size={13} /> Clear All
            </button>
          </div>

          <div className="between" style={{ flexWrap: 'wrap', paddingLeft: '28px' }}>
            <small className="hint">
              Separate multiple skills with commas or press Enter to add tags, then click Search (or press Enter again).
            </small>
          </div>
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
            accept=".pdf"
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
                Match by Original Resume (PDF)
              </b>
              <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {resumeFile
                  ? `Selected: ${resumeFile.name} (${(resumeFile.size / 1024).toFixed(1)} KB)`
                  : 'Upload your original resume PDF to extract skills and rank matching live jobs.'}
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
              <Upload size={13} /> {resumeFile ? 'Change PDF' : 'Upload Resume PDF'}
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

        {/* Feature 3: Tailored Vault Resume-Based Job Discovery */}
        <div
          className="ask"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '12px 16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 260px' }}>
            <Archive size={16} color="#566a94" style={{ flex: 'none' }} />
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <b style={{ fontSize: '13px', color: '#111' }}>
                Match from Tailored Vault (.md)
              </b>
              <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {vaultLoading
                  ? 'Loading saved resumes from Tailored Vault...'
                  : vaultError
                    ? vaultError
                    : vaultResumes.length > 0
                      ? `${vaultResumes.length} saved tailored resume${vaultResumes.length === 1 ? '' : 's'} available`
                      : 'No tailored resumes saved in Tailored Vault yet.'}
              </small>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 320px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => setVaultModalOpen(true)}
              disabled={loading || vaultLoading || vaultResumes.length === 0}
              aria-label="Open Tailored Vault to select a resume"
              title="Select a saved tailored resume from Vault"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                border: 'none',
                background: '#000',
                color: '#fff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: loading || vaultLoading || vaultResumes.length === 0 ? 'not-allowed' : 'pointer',
                opacity: loading || vaultLoading || vaultResumes.length === 0 ? 0.5 : 1,
                flexShrink: 0,
              }}
            >
              <Plus size={18} strokeWidth={2.5} />
            </button>

            {selectedVaultId && (
              <span style={{ fontSize: '12px', color: '#444', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {(() => {
                  const found = vaultResumes.find((r) => String(r.id) === String(selectedVaultId))
                  return found ? `#${found.id} · ${found.aimed_role || 'Tailored Resume'}` : `#${selectedVaultId}`
                })()}
              </span>
            )}

            <button
              type="button"
              className="pbtn ghost"
              onClick={loadVaultResumes}
              disabled={vaultLoading || loading}
              title="Refresh Tailored Vault list"
              style={{ padding: '6px 10px', fontSize: '12px' }}
            >
              <RefreshCw size={12} className={vaultLoading ? 'spin' : ''} /> Refresh
            </button>

            {selectedVaultId && (
              <button
                type="button"
                className="pbtn dark"
                onClick={() => runVaultMatch(selectedVaultId)}
                disabled={loading}
                style={{ padding: '6px 12px', fontSize: '12px' }}
              >
                {loading && mode === 'vault' ? (
                  <>
                    <RefreshCw size={13} className="spin" /> Matching...
                  </>
                ) : (
                  <>
                    <Sparkles size={13} /> Match Vault Resume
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
            <b>
              {mode === 'vault'
                ? 'Tailored Vault Matcher'
                : mode === 'resume'
                  ? 'Resume Profile Matcher'
                  : 'Job Discovery Agent'}
            </b>{' '}
            {mode === 'vault'
              ? activeVaultResume
                ? `processed Markdown resume #${activeVaultResume.id} (${activeVaultResume.aimed_role})`
                : 'processes saved Markdown resumes from Tailored Vault'
              : mode === 'resume'
                ? 'extracts your resume skills & ranks live job postings'
                : searchedTerms.length > 0
                  ? `matches jobs for: ${searchedTerms.join(', ')}`
                  : 'searches live job sources'}
            <em>→ {jobs.length} opportunities found</em>
          </span>
        </div>

        {/* Extracted Resume Profile Card */}
        {(mode === 'resume' || mode === 'vault') && profile && (
          <div className="ask beige" style={{ gap: '10px', padding: '14px 16px' }}>
            <div className="between" style={{ flexWrap: 'wrap' }}>
              <b style={{ fontSize: '13px', color: '#111' }}>
                {mode === 'vault' && activeVaultResume
                  ? `Extracted Profile · Vault #${activeVaultResume.id} (${activeVaultResume.aimed_role}${activeVaultResume.target_company ? ` @ ${activeVaultResume.target_company}` : ''})`
                  : 'Extracted Resume Profile'}
              </b>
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
              {mode === 'vault'
                ? 'Reading Tailored Vault Markdown resume and ranking matching live jobs...'
                : mode === 'resume'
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
            const cardMatchedSkills = job.matched_skills || []
            const shownSkills = cardMatchedSkills.slice(0, 5)
            const extraSkillCount = Math.max(0, cardMatchedSkills.length - shownSkills.length)

            return (
              <article
                key={`${job.title || 'job'}-${job.company || 'co'}-${idx}`}
                className="ask hk"
              >
                <div className="between">
                  <span className="plat">
                    {job.source || job.company || 'Job'}
                  </span>
                  {postingUrl ? (
                    <a
                      href={postingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${job.title || 'job'} posting in new tab`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#555' }}
                    >
                      Posting <ArrowUpRight size={14} color="#8b8b85" />
                    </a>
                  ) : (
                    <small>Posting link unavailable</small>
                  )}
                </div>

                <h3>
                  {postingUrl ? (
                    <a
                      href={postingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hk-title-link"
                    >
                      {job.title || job.role || 'Untitled Role'}
                    </a>
                  ) : (
                    job.title || job.role || 'Untitled Role'
                  )}
                </h3>

                <div className="meta">
                  <MapPin size={13} />
                  {job.location || (job.remote ? 'Remote' : 'Location not specified')}
                </div>

                {job.match_score != null && (
                  <div className="meta" style={{ fontWeight: 700, color: '#2f7a2f' }}>
                    Match score: {Math.round(job.match_score)}%
                  </div>
                )}

                {(shownSkills.length > 0 || job.matched_keywords?.length > 0) && (
                  <div className="tags ok">
                    {shownSkills.map((skill) => (
                      <span key={`sk-${skill}`}>{skill}</span>
                    ))}
                    {extraSkillCount > 0 && (
                      <span style={{ background: 'var(--beige)', color: '#444' }}>
                        +{extraSkillCount} more
                      </span>
                    )}
                    {shownSkills.length === 0 && (job.matched_keywords || []).slice(0, 3).map((kw) => (
                      <span key={`kw-${kw}`} style={{ background: 'var(--beige)', color: '#444' }}>
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                <div className="hk-foot" style={{ paddingTop: '6px' }}>
                  <div style={{ minWidth: 0 }}>
                    <small>Company</small>
                    <big style={{ color: '#111', fontSize: '17px', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {job.company || 'Company not listed'}
                    </big>
                  </div>
                  <span className="left">{job.remote ? 'Remote' : 'Open'}</span>
                </div>

                <div className="between" style={{ borderTop: '1px solid #ecece6', paddingTop: '10px', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="pbtn ghost"
                    onClick={() => setBreakdownJob(job)}
                    style={{ padding: '5px 10px', fontSize: '12px' }}
                  >
                    <SlidersHorizontal size={12} /> Match Breakdown
                  </button>

                  {isJobSaved(job, postingUrl) ? (
                    <a
                      href="#applications"
                      className="pbtn ghost"
                      style={{ padding: '5px 10px', fontSize: '12px', color: '#3f7a1f', borderColor: '#6aaa3a55' }}
                    >
                      <BookmarkCheck size={12} /> Saved
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="pbtn ghost"
                      disabled={!postingUrl || savingUrl === normalizeJobUrl(postingUrl)}
                      onClick={() => handleSaveJob(job)}
                      title={postingUrl ? 'Save job to Application Tracker' : 'Valid posting URL required to save'}
                      style={{ padding: '5px 10px', fontSize: '12px' }}
                    >
                      <Bookmark size={12} /> {savingUrl === normalizeJobUrl(postingUrl) ? 'Saving...' : 'Save Job'}
                    </button>
                  )}

                  {postingUrl && (
                    <a
                      href={postingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pbtn dark"
                      style={{ padding: '5px 10px', fontSize: '12px' }}
                    >
                      View Posting <ArrowUpRight size={12} />
                    </a>
                  )}
                </div>
              </article>
            )
          })}

          {!loading && !error && !jobs.length && (
            <div className="ask empty">
              {hasSearched
                ? 'No matching jobs found. Try a broader keyword, clear location filters, or upload a different PDF resume.'
                : 'Search by keyword above or upload your original resume PDF to discover matching jobs.'}
            </div>
          )}
        </div>
      </div>

      {/* Match Breakdown Modal */}
      {breakdownJob && (() => {
        const bd = breakdownJob.match_breakdown || {}
        const score = bd.overall_score ?? breakdownJob.match_score
        const matched = bd.matched_skills || {
          explicit: breakdownJob.matched_skills || [],
          inferred: breakdownJob.matched_keywords || [],
          source: mode === 'keyword' ? 'search_query' : 'resume',
        }
        const missing = bd.missing_skills || []
        const evidence = bd.evidence || []
        const rel = bd.role_relevance || {}
        const eduExp = bd.education_experience || {}
        const locCompat = bd.location_compatibility || {}
        const modalUrl = getValidPostingUrl(breakdownJob.url || breakdownJob.job_url)

        return (
          <div
            className="bd-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBreakdownJob(null)
            }}
          >
            <div
              className="bd-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="breakdown-modal-title"
            >
              <header className="between" style={{ alignItems: 'flex-start', borderBottom: '1px solid #deded8', paddingBottom: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <small style={{ color: '#666' }}>
                    {breakdownJob.company || 'Company not listed'} · {breakdownJob.source || 'Job Source'}
                  </small>
                  <h2 id="breakdown-modal-title" style={{ margin: '2px 0 0', fontSize: '18px', color: '#111' }}>
                    {breakdownJob.title || 'Match Breakdown'}
                  </h2>
                </div>
                <button
                  type="button"
                  className="pbtn ghost"
                  onClick={() => setBreakdownJob(null)}
                  aria-label="Close match breakdown"
                  style={{ padding: '6px 10px' }}
                >
                  <X size={15} /> Close
                </button>
              </header>

              {/* 1. Overall Match Score */}
              <section className="bd-sec">
                <div className="between">
                  <h4>1. Overall Match Score</h4>
                  <span className="chip soft">
                    {bd.score_source === 'resume_match'
                      ? 'Resume Match'
                      : bd.score_source === 'keyword_search'
                        ? 'Keyword Relevance'
                        : 'Filter Only'}
                  </span>
                </div>
                <div className="between" style={{ gap: '12px' }}>
                  <b style={{ fontSize: '24px', color: score != null ? '#2f7a2f' : '#666' }}>
                    {score != null ? `${Math.round(score)}%` : 'Not scored'}
                  </b>
                  {score != null && (
                    <div className="bar" style={{ flex: 1, margin: 0 }}>
                      <i style={{ width: `${Math.min(100, Math.max(0, score))}%`, background: score >= 70 ? '#6aaa3a' : score >= 40 ? '#e0a43a' : '#d9573a' }} />
                    </div>
                  )}
                </div>
                {bd.description_available === false && (
                  <small>Note: This listing provides minimal description text; missing details are not penalized.</small>
                )}
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 2. Matched Skills */}
              <section className="bd-sec">
                <div className="between">
                  <h4>2. Matched Skills</h4>
                  <span className="chip soft">
                    {matched.source === 'resume' ? 'Verified in Resume' : 'Matched Search Terms'}
                  </span>
                </div>
                {(matched.explicit || []).length > 0 ? (
                  <div>
                    <small style={{ display: 'block', marginBottom: '6px' }}>Explicitly stated &amp; matched:</small>
                    <div className="tags ok">
                      {matched.explicit.map((s) => (
                        <span key={`bd-exp-${s}`}>{s}</span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <small>No explicit skill overlap detected.</small>
                )}
                {(matched.inferred || []).length > 0 && (
                  <div>
                    <small style={{ display: 'block', marginBottom: '6px' }}>Inferred / domain alignment:</small>
                    <div className="tags">
                      {matched.inferred.map((k) => (
                        <span key={`bd-inf-${k}`}>{k}</span>
                      ))}
                    </div>
                  </div>
                )}
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 3. Missing Skills */}
              <section className="bd-sec">
                <h4>3. Missing / Unmatched Listing Skills</h4>
                {missing.length > 0 ? (
                  <div className="tags gap">
                    {missing.map((s) => (
                      <span key={`bd-miss-${s}`}>{s}</span>
                    ))}
                  </div>
                ) : (
                  <small>{bd.missing_skills_note || 'No missing skills detected from the job listing.'}</small>
                )}
                {missing.length > 0 && bd.missing_skills_note && (
                  <small>{bd.missing_skills_note}</small>
                )}
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 4. Evidence */}
              <section className="bd-sec">
                <h4>4. Resume Evidence</h4>
                {evidence.length > 0 ? (
                  <ul className="bd-ev">
                    {evidence.map((ev, i) => (
                      <li key={`ev-${ev.skill}-${i}`}>
                        <b style={{ color: '#2f7a2f' }}>{ev.skill}</b>{' '}
                        <span className="chip soft" style={{ fontSize: '10px', marginLeft: '4px' }}>{ev.source}</span>
                        <div style={{ marginTop: '4px', color: '#444' }}>{ev.snippet}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <small>{bd.evidence_note || 'No resume evidence available for this search.'}</small>
                )}
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 5. Role Relevance */}
              <section className="bd-sec">
                <div className="between">
                  <h4>5. Role Relevance</h4>
                  <span className="chip soft">{rel.level || 'Not evaluated'}</span>
                </div>
                <p style={{ margin: 0, fontSize: '13px', color: '#222' }}>
                  {rel.summary || 'Relevance details unavailable.'}
                </p>
                {(rel.aligned_items || []).length > 0 && (
                  <ul className="bd-ev">
                    {rel.aligned_items.map((item, i) => (
                      <li key={`rel-${i}`}>{item}</li>
                    ))}
                  </ul>
                )}
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 6. Education & Experience Compatibility */}
              <section className="bd-sec">
                <h4>6. Education &amp; Experience Compatibility</h4>
                <div className="bd-grid2" style={{ fontSize: '12px' }}>
                  <div>
                    <small style={{ display: 'block', fontWeight: 700, color: '#333' }}>Job Listing Requirements</small>
                    <div>Experience: {eduExp.job_experience_req || 'Not specified in listing'}</div>
                    <div>Education: {eduExp.job_education_req || 'Not specified in listing'}</div>
                  </div>
                  <div>
                    <small style={{ display: 'block', fontWeight: 700, color: '#333' }}>Your Profile</small>
                    <div>
                      Experience:{' '}
                      {(eduExp.candidate_experience || []).length > 0
                        ? eduExp.candidate_experience.join(' | ')
                        : 'Not available'}
                    </div>
                    <div>
                      Education:{' '}
                      {(eduExp.candidate_education || []).length > 0
                        ? eduExp.candidate_education.join(' | ')
                        : 'Not available'}
                    </div>
                  </div>
                </div>
                <small>{eduExp.assessment || 'Information not available for full comparison.'}</small>
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              {/* 7. Location Compatibility */}
              <section className="bd-sec">
                <div className="between">
                  <h4>7. Location Compatibility</h4>
                  <span className="chip soft">{locCompat.status || 'Not specified'}</span>
                </div>
                <div style={{ fontSize: '12.5px', color: '#222', display: 'grid', gap: '3px' }}>
                  <div>
                    <b>Listing:</b> {locCompat.job_location || 'Not specified'} · <b>Work mode:</b> {locCompat.work_mode || 'Not specified'}
                  </div>
                  <div>
                    <b>Your filter:</b> {locCompat.requested_location || 'Any'}{locCompat.remote_only ? ' (Remote only)' : ''}
                  </div>
                </div>
                <small>{locCompat.note || 'Location compatibility details unavailable.'}</small>
                {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>

              <footer className="between" style={{ borderTop: '1px solid #deded8', paddingTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {modalUrl ? (
                    <a
                      href={modalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pbtn dark"
                    >
                      Open Job Posting <ArrowUpRight size={14} />
                    </a>
                  ) : (
                    <small>Direct posting link unavailable</small>
                  )}
                  {isJobSaved(breakdownJob, modalUrl) ? (
                    <a
                      href="#applications"
                      className="pbtn ghost"
                      style={{ color: '#3f7a1f', borderColor: '#6aaa3a55' }}
                    >
                      <BookmarkCheck size={14} /> Saved in Tracker
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="pbtn ghost"
                      disabled={!modalUrl || savingUrl === normalizeJobUrl(modalUrl)}
                      onClick={() => handleSaveJob(breakdownJob)}
                    >
                      <Bookmark size={14} /> Save Job
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="pbtn ghost"
                  onClick={() => setBreakdownJob(null)}
                >
                  Close
                </button>
              </footer>
            </div>
          </div>
        )
      })()}
      {vaultModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tailored Resume Vault"
          onClick={() => setVaultModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              color: '#111',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Tailored Resume Vault</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#666' }}>Click a saved resume to select and match jobs</p>
              </div>
              <button
                type="button"
                className="pbtn ghost"
                onClick={() => setVaultModalOpen(false)}
                aria-label="Close Vault popup"
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                <X size={15} /> Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: '14px 20px', display: 'grid', gap: '10px' }}>
              {vaultResumes.map((r) => {
                const isSelected = String(r.id) === String(selectedVaultId)
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectVaultResume({ target: { value: String(r.id) } })
                      setVaultModalOpen(false)
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #000' : '1px solid #e5e5e0',
                      background: isSelected ? '#f7f7f4' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#111' }}>
                        #{r.id} · {r.aimed_role || 'Tailored Resume'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>
                        {r.target_company || 'General'}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                        {r.has_valid_markdown === false ? ' · [No .md]' : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#000' }}>
                      {isSelected ? 'Selected' : 'Select →'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
