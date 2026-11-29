import { useEffect, useState } from 'react'
import { FileText, Download, Trash2, Calendar, Building, Sparkles, ArrowUpRight } from 'lucide-react'
import { fetchResumeHistory, deleteResumeFromHistory } from '../api.js'

export default function TailoredVault() {
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedResume, setSelectedResume] = useState(null)

  const loadVault = async () => {
    setLoading(true)
    try {
      const data = await fetchResumeHistory()
      setHistory(data || [])
      if (data && data.length > 0 && !selectedResume) {
        setSelectedResume(data[0])
      }
    } catch (err) {
      console.error('Failed to load resume vault:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadVault()
  }, [])

  const handleDelete = async (id, e) => {
    e.stopPropagation()
    if (!window.confirm('Delete this tailored resume record from the database?')) return
    try {
      await deleteResumeFromHistory(id)
      setHistory((prev) => prev.filter((r) => r.id !== id))
      if (selectedResume?.id === id) {
        setSelectedResume(null)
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
    <section className="pond pg">
      <div className="pg-in fixed">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>TAILORED RESUME VAULT</h1>
          <span className="mcp-badge">
            <i /> Database Tracked · SQLite Table <code>tailored_resumes</code>
          </span>
        </header>

        <div className="ivx" style={{ height: 'calc(100vh - 120px)' }}>
          {/* Left Column: List of stored tailored resumes */}
          <aside className="iv-side" style={{ width: '340px', overflowY: 'auto' }}>
            <div className="ask cx" style={{ padding: '16px' }}>
              <div className="between" style={{ marginBottom: '12px' }}>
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
                        className={`rnd ${isSelected ? 'on' : ''}`}
                        style={{
                          cursor: 'pointer',
                          padding: '12px',
                          borderRadius: '8px',
                          border: isSelected ? '1.5px solid #d9573a' : '1px solid #e2e2dc',
                          background: isSelected ? '#fff9f7' : '#fff',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                        }}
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

          {/* Right Column: Full Resume Preview & Download */}
          <section className="ask chatc" style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
            {selectedResume ? (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <header className="between" style={{ borderBottom: '1px solid #deded8', paddingBottom: '14px', marginBottom: '16px' }}>
                  <div>
                    <h2 style={{ fontSize: '20px', color: '#111', margin: 0 }}>
                      {selectedResume.aimed_role}
                    </h2>
                    <small style={{ color: '#666' }}>
                      Target: {selectedResume.target_company || 'General Tech'} · Saved {new Date(selectedResume.created_at).toLocaleString()}
                    </small>
                  </div>
                  <button className="pbtn dark" onClick={() => downloadResume(selectedResume)}>
                    <Download size={14} /> Download (.md)
                  </button>
                </header>

                <div className="sres" style={{ flex: 1, overflowY: 'auto', background: '#fff', padding: '20px', borderRadius: '8px', border: '1px solid #e6e6e2' }}>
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
                  <pre style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'monospace',
                    fontSize: '12px',
                    lineHeight: '1.6',
                    background: '#fafafa',
                    padding: '14px',
                    borderRadius: '6px',
                    border: '1px solid #eee',
                    marginTop: '8px',
                  }}>
                    {selectedResume.full_tailored_text || 'No markdown body saved.'}
                  </pre>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#888' }}>
                Select a stored tailored resume from the left to view and download.
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  )
}
