import { useRef, useState, useEffect } from 'react'
import { Check, Download, RefreshCw, Upload, FileText, Sparkles, Mic } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { uploadAndTailorResume } from '../api.js'

function Mark({ on, children }) {
  return on ? <mark className="tl">{children}</mark> : <>{children}</>
}

export default function Resume() {
  const pond = useRef(null), pick = useRef(null)
  usePond(pond)

  const [file, setFile] = useState(null)
  const [url, setUrl] = useState('')
  const [over, setOver] = useState(false)
  const [role, setRole] = useState('')
  const [targetCompany, setTargetCompany] = useState('')
  const [extractedText, setExtractedText] = useState('')

  const [tailoredData, setTailoredData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [ap, setAp] = useState(new Set())
  const [saved, setSaved] = useState(false)

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const onSelectFile = (selected) => {
    if (!selected) return
    setFile(selected)
    setTailoredData(null)
    setExtractedText('')
    setAp(new Set())
    if (/pdf|image/.test(selected.type)) {
      setUrl(URL.createObjectURL(selected))
    } else {
      setUrl('')
    }
  }

  const drop = (e) => {
    e.preventDefault()
    setOver(false)
    onSelectFile(e.dataTransfer.files?.[0])
  }

  const startTailoring = async () => {
    if (!file) {
      alert('Please upload a resume file (PDF or TXT) first.')
      return
    }
    if (!role.trim()) {
      alert('Please enter your target role (e.g. Senior Backend Engineer).')
      return
    }

    setLoading(true)
    setAp(new Set())
    setSaved(false)

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('aimed_role', role)
      formData.append('target_company', targetCompany)

      // Pass user's saved handles if present in localStorage
      try {
        const saved = localStorage.getItem('ark_handles')
        if (saved) {
          const parsed = JSON.parse(saved)
          if (parsed.github_username) formData.append('github_username', parsed.github_username)
          if (parsed.leetcode_username) formData.append('leetcode_username', parsed.leetcode_username)
        }
      } catch (e) {
        // ignore
      }

      const res = await uploadAndTailorResume(formData)
      setTailoredData(res)
      if (res.extracted_text) {
        setExtractedText(res.extracted_text)
      }
    } catch (err) {
      console.error('Tailoring error:', err)
      alert(`Error tailoring resume: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  const toggle = (id) => {
    setAp((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const applyAll = () => {
    if (!tailoredData) return
    const ids = (tailoredData.suggestions || []).map((s) => s.id)
    ids.push('summary', 'skills', 'bullet')
    setAp(new Set(ids))
  }

  const save = () => {
    if (!tailoredData) return
    const textToSave = tailoredData.full_tailored_text || extractedText
    const blob = new Blob([textToSave], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Tailored_Resume_${(role || 'Engineer').replace(/\s+/g, '_')}.md`
    a.click()
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }
      const findCoursesForGaps = () => {
    if (!tailoredData) return
    const gaps = [
      ...(tailoredData.skill_gaps || []),
      ...(tailoredData.added_skills || []),
    ].map((g) => String(g).trim()).filter(Boolean)
    let areas = [...new Set(gaps)].slice(0, 2)
    if (!areas.length) areas = [role.trim() || 'software engineering']
    try {
      localStorage.setItem('ark_courses_seed', JSON.stringify({ role: role.trim(), areas, source: 'resume', at: Date.now() }))
    } catch (e) {
      // storage blocked: the courses page will open with its default search
    }
    window.location.hash = '#courses'
  }
  const practiceInterview = () => {
    if (!tailoredData) return
    const seed = {
      role: role.trim(),
      company: targetCompany.trim(),
      resume: (extractedText || '').slice(0, 6000),
      skill_gaps: tailoredData.skill_gaps || [],
      at: Date.now(),
    }
    try {
      localStorage.setItem('ark_interview_seed', JSON.stringify(seed))
    } catch (e) {
      // storage blocked: the interview page will simply open empty
    }
    window.location.hash = '#interview'
  }

  const done = !!tailoredData
  const score = done ? Math.min(96, 62 + ap.size * 10) : 0
  const R = 40, C = 2 * Math.PI * R

  return (
    <section className="pond rs" ref={pond}>
      <div className="pond-in rs-in">
        {/* Left Column: Pure Upload Zone or Live Document Preview */}
        <section
          className={'ask a4' + (over ? ' over' : '') + (file ? ' has' : '')}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          onClick={() => !file && pick.current?.click()}
          style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column' }}
        >
          <input
            ref={pick}
            type="file"
            accept=".pdf,.doc,.docx,.txt"
            hidden
            onChange={(e) => onSelectFile(e.target.files?.[0])}
          />

          {!file ? (
            <div className="a4-empty" style={{ cursor: 'pointer', textAlign: 'center', padding: '40px 20px' }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: '#f2f2ee',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
                color: '#d9573a',
              }}>
                <Upload size={28} />
              </div>
              <b style={{ fontSize: '18px', color: '#111', display: 'block', marginBottom: '6px' }}>
                Upload Your Resume
              </b>
              <span className="hint" style={{ display: 'block', marginBottom: '18px' }}>
                Drag and drop your PDF or TXT file here, or click to browse
              </span>
              <button
                className="pbtn dark"
                onClick={(e) => { e.stopPropagation(); pick.current?.click() }}
              >
                Choose File
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#333' }}>
                  {file.name} ({(file.size / 1024).toFixed(1)} KB)
                </span>
                <button
                  className="pbtn ghost"
                  onClick={() => pick.current?.click()}
                  style={{ fontSize: '11px', padding: '3px 8px' }}
                >
                  Change File
                </button>
              </div>

              {/* PDF Viewer or Live Text Content */}
              {file.type === 'application/pdf' && url && !done ? (
                <object
                  className="a4-prev"
                  data={url + '#toolbar=0&navpanes=0'}
                  type="application/pdf"
                  aria-label={file.name}
                  style={{ flex: 1, width: '100%', height: '100%', borderRadius: '4px' }}
                />
              ) : (
                <div className="sres" style={{ flex: 1, overflowY: 'auto' }}>
                  {done ? (
                    <div>
                      <h4>Tailored Summary</h4>
                      <p>
                        <Mark on={ap.has('summary')}>
                          {ap.has('summary') ? tailoredData.summary_tailored : (tailoredData.summary_original || 'Uploaded summary')}
                        </Mark>
                      </p>

                      {tailoredData.bullet_improvements?.length > 0 && (
                        <>
                          <h4>Bullet Improvements</h4>
                          <ul>
                            {tailoredData.bullet_improvements.map((b, idx) => (
                              <li key={idx}>
                                <Mark on={ap.has('bullet')}>
                                  {ap.has('bullet') ? b.after : b.before}
                                </Mark>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}

                      {tailoredData.added_skills?.length > 0 && (
                        <>
                          <h4>Skills Added for Role</h4>
                          <p>
                            <Mark on={ap.has('skills')}>
                              {tailoredData.added_skills.join(', ')}
                            </Mark>
                          </p>
                        </>
                      )}

                      <h4 style={{ marginTop: '16px' }}>Full Generated Resume Draft</h4>
                      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.6', background: '#fcfcfc', padding: '10px', borderRadius: '4px' }}>
                        {tailoredData.full_tailored_text}
                      </pre>
                    </div>
                  ) : (
                    <div>
                      <h4>Resume Document</h4>
                      <p style={{ color: '#666', fontSize: '12px', lineHeight: '1.6' }}>
                        File ready: <b>{file.name}</b>. Enter your target role on the right and click <b>"Tailor Resume"</b> to start the AI analysis.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Target Details & AI Tailor Controls */}
        <div className="rs-side">
          <section className="ask rsc">
            <header className="between">
              <b>Target Role & Company</b>
              <span className="chip soft">ARK Senior SWE Agent</span>
            </header>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
              <div>
                <small style={{ fontWeight: '600', color: '#555' }}>Aimed Role *</small>
                <input
                  className="f-in"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Senior Backend Engineer"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', marginTop: '4px' }}
                />
              </div>
              <div>
                <small style={{ fontWeight: '600', color: '#555' }}>Target Company (Optional)</small>
                <input
                  className="f-in"
                  value={targetCompany}
                  onChange={(e) => setTargetCompany(e.target.value)}
                  placeholder="e.g. Google, Stripe, Startups"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', marginTop: '4px' }}
                />
              </div>
            </div>

            <div className="arow" style={{ marginTop: '14px' }}>
              <button
                className="pbtn dark"
                onClick={startTailoring}
                disabled={loading || !file || !role.trim()}
                style={{ width: '100%', padding: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                {loading ? (
                  <>
                    <RefreshCw size={15} className="spin" /> Tailoring with Senior SWE Agent...
                  </>
                ) : (
                  <>
                    <Sparkles size={15} /> Tailor Resume
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Skill Alignment & ATS Score */}
          <section className="ask rsc">
            <header className="between">
              <b>Skill Alignment & Match</b>
              {done && <span className="chip soft">{ap.size} edits applied</span>}
            </header>
            {!done ? (
              <small className="empty-s">Upload your resume and click Tailor to see keyword match, additions, and gaps.</small>
            ) : (
              <div className="match">
                <div className="mring">
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r={R} className="tr" />
                    <circle
                      cx="50"
                      cy="50"
                      r={R}
                      className="fg"
                      style={{
                        strokeDasharray: C,
                        strokeDashoffset: C * (1 - score / 100),
                      }}
                    />
                  </svg>
                  <div>
                    <b>{score}</b>
                    <small>/ 100</small>
                  </div>
                </div>
                <div className="kws">
                  <small>Skills Found & Added</small>
                  <div className="tags">
                    {(tailoredData.matched_skills || []).map((k) => (
                      <span key={k} className="ok">{k}</span>
                    ))}
                    {(tailoredData.added_skills || []).map((k) => (
                      <span key={k} className={ap.has('skills') ? 'ok' : 'gap'}>
                        +{k} {ap.has('skills') ? '✓' : ''}
                      </span>
                    ))}
                    {(tailoredData.skill_gaps || []).map((k) => (
                      <span key={k} className="gap">Gap: {k}</span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Suggested Edits */}
          <section className="ask rsc grow">
            <header className="between">
              <b>Suggested Changes (Click to apply & preview)</b>
              {done && <button className="pbtn ghost" onClick={applyAll}>Apply all</button>}
            </header>
            {!done ? (
              <small className="empty-s">Specific suggestions tailored to your target role will appear here.</small>
            ) : (
              <div className="sugs">
                {/* Summary Suggestion */}
                <div className="sg" style={{ borderColor: ap.has('summary') ? '#3f7a1f' : '#deded8' }}>
                  <div className="t">
                    <b>Lead with Targeted Summary</b>
                    <small style={{ color: '#666', marginTop: '2px' }}>
                      Replaces generic overview with high-impact summary for {role}.
                    </small>
                  </div>
                  <button
                    className={`pbtn ${ap.has('summary') ? 'ghost' : 'dark'}`}
                    onClick={() => toggle('summary')}
                    style={{ fontSize: '12px', minWidth: '75px' }}
                  >
                    {ap.has('summary') ? <span className="applied"><Check size={13} /> Applied</span> : 'Apply'}
                  </button>
                </div>

                {/* Added Skills Suggestion */}
                {tailoredData.added_skills?.length > 0 && (
                  <div className="sg" style={{ borderColor: ap.has('skills') ? '#3f7a1f' : '#deded8' }}>
                    <div className="t">
                      <b>Add Required Skills: {tailoredData.added_skills.join(', ')}</b>
                      <small style={{ color: '#666', marginTop: '2px' }}>
                        Required tools identified for {targetCompany || role}.
                      </small>
                    </div>
                    <button
                      className={`pbtn ${ap.has('skills') ? 'ghost' : 'dark'}`}
                      onClick={() => toggle('skills')}
                      style={{ fontSize: '12px', minWidth: '75px' }}
                    >
                      {ap.has('skills') ? <span className="applied"><Check size={13} /> Applied</span> : 'Apply'}
                    </button>
                  </div>
                )}

                {/* Bullet Improvements */}
                {tailoredData.bullet_improvements?.length > 0 && (
                  <div className="sg" style={{ borderColor: ap.has('bullet') ? '#3f7a1f' : '#deded8' }}>
                    <div className="t">
                      <b>Quantify Experience Bullets</b>
                      <small style={{ color: '#666', marginTop: '2px' }}>
                        Adds metrics and performance impact to your bullets.
                      </small>
                    </div>
                    <button
                      className={`pbtn ${ap.has('bullet') ? 'ghost' : 'dark'}`}
                      onClick={() => toggle('bullet')}
                      style={{ fontSize: '12px', minWidth: '75px' }}
                    >
                      {ap.has('bullet') ? <span className="applied"><Check size={13} /> Applied</span> : 'Apply'}
                    </button>
                  </div>
                )}

                {/* Other Suggestions */}
                {tailoredData.suggestions?.map((s) => (
                  <div className="sg" key={s.id}>
                    <div className="t">
                      <b>{s.title}</b>
                      <small>{s.why}</small>
                    </div>
                    {s.course ? (
                      <a className="pbtn ghost" href="#courses" style={{ fontSize: '12px' }}>
                        Find course
                      </a>
                    ) : (
                      <button
                        className={`pbtn ${ap.has(s.id) ? 'ghost' : 'dark'}`}
                        onClick={() => toggle(s.id)}
                        style={{ fontSize: '12px', minWidth: '75px' }}
                      >
                        {ap.has(s.id) ? <span className="applied"><Check size={13} /> Applied</span> : 'Apply'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

                        {done && (
              <div className="dl" style={{ marginTop: '16px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  className="pbtn dark"
                  onClick={practiceInterview}
                  style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <Mic size={14} /> Practice interview for this resume
                </button>
                <button className="pbtn" onClick={findCoursesForGaps} style={{ flexBasis: '100%' }}>
                  Find courses for my skill gaps
                </button>
                <a href="#vault" className="pbtn ghost" style={{ flex: 1, textAlign: 'center' }}>
                  View in Vault
                </a>
                <button className="pbtn dark" onClick={save} style={{ flex: 1 }}>
                  <Download size={14} /> {saved ? 'Saved ✓' : 'Download (.md)'}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  )
}
