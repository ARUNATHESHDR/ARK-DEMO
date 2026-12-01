import { useEffect, useRef, useState } from 'react'
import { Download, Trash2, Calendar, Building } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchResumeHistory, deleteResumeFromHistory } from '../api.js'

export default function TailoredVault() {
  const pond = useRef(null)
  usePond(pond)

  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedResume, setSelectedResume] = useState(null)

  const loadVault = async () => {
    setLoading(true)
    try {
      const data = await fetchResumeHistory()
      setHistory(data || [])
      if (data && data.length > 0 && !selectedResume) {
        // Wait for user click to open popup
      }
    } catch (err) {
      console.error('Failed to load resume vault:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadVault()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleDelete = async (id, e) => {
    e.stopPropagation()
    if (!window.confirm('Delete this tailored resume record from the database?')) return
    try {
      await deleteResumeFromHistory(id)
      const rest = history.filter((r) => r.id !== id)
      setHistory(rest)
      if (selectedResume?.id === id) {
        setSelectedResume(rest.length ? rest[0] : null)
      }
    } catch (err) {
      console.error('Delete error:', err)
    }
  }

  const downloadResume = (r) => {
    const text = r.full_tailored_text || r.summary_tailored || ''
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Tailored_${r.aimed_role.replace(/\s+/g, '_')}_#${r.id}.md`
    a.click()
  }

  return (
    <section className="pond pg fixed-pg" ref={pond}>
      <div className="pg-in fixed">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>TAILORED RESUME VAULT</h1>
          <span className="mcp-badge">
            <i /> Database Tracked · SQLite Table <code>tailored_resumes</code>
          </span>
        </header>

        <div className="split-view">
          <aside className="split-list">
            <div className="ask cx" style={{ padding: '16px' }}>
              <div className="between" style={{ marginBottom: '10px' }}>
                <b>Saved Tailored Resumes</b>
                <span className="chip soft">{history.length} saved</span>
              </div>

              {loading ? (
                <div style={{ color: '#666', fontSize: '12px', padding: '10px' }}>Loading vault from database...</div>
              ) : history.length === 0 ? (
                <div style={{ color: '#888', fontSize: '12px', padding: '16px 0', textAlign: 'center' }}>
                  No tailored resumes stored yet. Head to <b>Resume Tailor</b> to upload a resume and generate role-specific versions.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {history.map((r) => {
                    const isSelected = selectedResume?.id === r.id
                    return (
                      <div
                        key={r.id}
                        onClick={() => setSelectedResume(r)}
                        className={`vault-item ${isSelected ? 'on' : ''}`}
                      >
                        <div className="between">
                          <b style={{ color: '#111', fontSize: '13px' }}>{r.aimed_role}</b>
                          <button
                            className="pbtn ghost"
                            onClick={(e) => handleDelete(r.id, e)}
                            title="Delete resume"
                            style={{ padding: '2px 5px', color: '#999' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>

                        {r.target_company && (
                          <small style={{ color: '#555', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Building size={11} /> {r.target_company}
                          </small>
                        )}

                        <div className="between" style={{ marginTop: '4px' }}>
                          <small style={{ color: '#888', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Calendar size={11} /> {new Date(r.created_at).toLocaleDateString()}
                          </small>
                          <span className="chip soft" style={{ fontSize: '10px' }}>
                            #{r.id}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </aside>

          <section
            style={{
              display: selectedResume ? 'flex' : 'none',
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: 'rgba(0,0,0,0.55)',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              margin: 0,
              maxWidth: 'none',
              borderRadius: 0,
            }}
            onClick={() => setSelectedResume(null)}
          >
            {selectedResume ? (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  background: '#fff',
                  color: '#111',
                  borderRadius: '14px',
                  width: '100%',
                  maxWidth: '780px',
                  maxHeight: '85vh',
                  overflowY: 'auto',
                  overflowX: 'hidden',
                  overflowWrap: 'anywhere',
                  padding: '22px',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.28)',
                }}
              >
                <header className="between split-detail-hd">
                  <div>
                    <h2 style={{ fontSize: '18px', color: '#111', margin: 0 }}>
                      {selectedResume.aimed_role}
                    </h2>
                    <small style={{ color: '#666' }}>
                      Target: {selectedResume.target_company || 'General Tech'} · Saved {new Date(selectedResume.created_at).toLocaleString()}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button className="pbtn dark" onClick={() => downloadResume(selectedResume)}>
                      <Download size={14} /> Download (.md)
                    </button>
                    <button className="pbtn ghost" onClick={() => setSelectedResume(null)}>
                      Close
                    </button>
                  </div>
                </header>

                <div className="split-detail-body">
                  <div className="vault-doc">
                    {selectedResume.summary_tailored && (
                      <div style={{ marginBottom: '16px' }}>
                        <h4>Tailored Summary Snapshot</h4>
                        <p style={{ lineHeight: '1.6', color: '#222' }}>{selectedResume.summary_tailored}</p>
                      </div>
                    )}

                    {selectedResume.added_skills?.length > 0 && (
                      <div style={{ marginBottom: '16px' }}>
                        <h4>Key Role Competencies Added</h4>
                        <div className="tags" style={{ marginTop: '6px' }}>
                          {selectedResume.added_skills.map((s) => (
                            <span key={s} className="ok">+{s}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    <h4>Full Tailored Document Content</h4>
                    <pre className="doc-pre">
                      {selectedResume.full_tailored_text || 'No markdown body saved.'}
                    </pre>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </section>
  )
}
